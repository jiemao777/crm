import { beforeAll, expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { RemindersService } from "../src/reminders/reminders.service";
import { replaceOrderSampleRevisions } from "../src/samples/order-sample-revisions";
import { createSample } from "../src/samples/samples.contracts";
import { SamplesService } from "../src/samples/samples.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	target.hostname !== "127.0.0.1" ||
	!/^\/samples_isolated_test_[a-f0-9]{32}$/.test(target.pathname) ||
	target.pathname.slice(1) !== process.env.OWNED_TEST_DATABASE
)
	requireOwnedMailDatabase();

const service = new SamplesService(db);
const initial = createSample.parse({
	companyId: "customer-one",
	kind: "CUSTOM",
	revision: {
		product: "杯子",
		quantity: 2,
		variant: "180 ml",
		requirements: "加厚",
		items: [
			{
				productName: "杯子",
				quantity: 2,
				unit: "pcs",
				specification: "180 ml",
			},
		],
	},
});

beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Samples",
			slug: "samples",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	for (const user of ["sales", "outsider"]) {
		await db.user.create({
			data: { id: user, name: user, email: `${user}@example.invalid` },
		});
		await db.member.create({
			data: {
				id: user,
				organizationId: WORKSPACE_ID,
				userId: user,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessRole.create({
			data: {
				id: user,
				name: user,
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "company", action: "update", scope: "own" },
					{ resource: "customer_pool", action: "read", scope: "all" },
				],
			},
		});
		await db.accessMember.create({ data: { userId: user, roleIds: [user] } });
	}
	for (const id of [
		"customer-one",
		"customer-two",
		"customer-public",
		"customer-recycled",
	])
		await db.company.create({
			data: {
				id,
				name: id,
				ownerId: id === "customer-public" ? null : "sales",
				poolEnteredAt: id === "customer-public" ? new Date() : null,
				poolState: id === "customer-public" ? "PUBLIC" : "PRIVATE",
			},
		});
	await db.customerRecycleEntry.create({
		data: { companyId: "customer-recycled", deletedById: "sales" },
	});
	await db.salesOrder.create({
		data: {
			id: "bulk",
			companyId: "customer-one",
			orderNumber: "BULK-01",
			totalAmount: 1000,
		},
	});
});

test("creates independently of the inquiry, locks sent specifications, and retains the exact confirmed revision on orders", async () => {
	const { id } = await service.create("sales", initial);
	const base = await service.detail("sales", id);
	expect(base.dealId).toBeNull();
	expect(base.revisions[0]?.items[0]?.specification).toBe("180 ml");
	expect(await service.confirmed("sales", initial.companyId)).toEqual([]);
	await expect(service.detail("outsider", id)).rejects.toBeInstanceOf(
		NotFoundException,
	);
	await expect(
		service.updateRevision("outsider", {
			id,
			expectedVersion: 1,
			revision: initial.revision,
		}),
	).rejects.toBeInstanceOf(NotFoundException);
	await service.shipment("sales", {
		id,
		expectedVersion: 1,
		shipTo: "测试地址",
		courier: "FedEx",
		trackingNo: "1234567890",
		shippedAt: "2026-11-20",
	});
	await expect(
		service.updateRevision("sales", {
			id,
			expectedVersion: 2,
			revision: { ...initial.revision, variant: "300 ml" },
		}),
	).rejects.toBeInstanceOf(ConflictException);
	await service.delivery("sales", {
		id,
		expectedVersion: 2,
		deliveredAt: "2026-11-23",
	});
	const reminders = new RemindersService(db);
	const now = new Date("2026-11-27T03:00:00.000Z");
	await Promise.all([reminders.runDue(now), reminders.runDue(now)]);
	expect(
		await db.activity.count({
			where: { companyId: initial.companyId, subject: { contains: "已签收" } },
		}),
	).toBe(1);
	await service.feedback("sales", {
		id,
		expectedVersion: 3,
		feedback: "确认",
		decision: "APPROVED",
		feedbackDate: "2026-11-27",
	});
	const [confirmed] = await service.confirmed("sales", initial.companyId);
	expect(confirmed?.version).toBe(1);
	if (!confirmed) throw new Error("Expected approved sample");
	await db.$transaction((tx) =>
		replaceOrderSampleRevisions(tx, "sales", {
			orderId: "bulk",
			companyId: initial.companyId,
			sampleRevisionIds: [confirmed.id],
		}),
	);
	const changes = await Promise.allSettled([
		service.newRevision("sales", { id, expectedVersion: 4 }),
		service.newRevision("sales", { id, expectedVersion: 4 }),
	]);
	expect(
		changes.filter((change) => change.status === "fulfilled"),
	).toHaveLength(1);
	expect(changes.find((change) => change.status === "rejected")).toMatchObject({
		reason: expect.any(ConflictException),
	});
	const revised = await service.detail("sales", id);
	expect(
		revised.revisions.map(({ version, trackingNo, customerFeedback }) => ({
			version,
			trackingNo,
			customerFeedback,
		})),
	).toEqual([
		{ version: 2, trackingNo: null, customerFeedback: null },
		{ version: 1, trackingNo: "1234567890", customerFeedback: "确认" },
	]);
	expect(
		await db.salesOrderSampleRevision.findUnique({
			where: {
				orderId_revisionId: { orderId: "bulk", revisionId: confirmed.id },
			},
		}),
	).not.toBeNull();
	await service.archive("sales", { id, expectedVersion: 5 });
	expect(await service.confirmed("sales", initial.companyId)).toEqual([]);
	await db.$transaction((tx) =>
		replaceOrderSampleRevisions(tx, "sales", {
			orderId: "bulk",
			companyId: initial.companyId,
			sampleRevisionIds: [confirmed.id],
		}),
	);
	await expect(
		db.$transaction((tx) =>
			replaceOrderSampleRevisions(tx, "sales", {
				orderId: "bulk",
				companyId: "customer-two",
				sampleRevisionIds: [confirmed.id],
			}),
		),
	).rejects.toBeInstanceOf(ConflictException);
});

test("keeps historical sample detail accessible after the inquiry is removed and enforces the customer lifecycle", async () => {
	await expect(
		service.create("sales", { ...initial, companyId: "customer-recycled" }),
	).rejects.toBeInstanceOf(ConflictException);
	await expect(
		service.create("sales", { ...initial, companyId: "customer-public" }),
	).rejects.toBeInstanceOf(NotFoundException);
	const deal = await db.deal.create({
		data: { companyId: "customer-two", name: "旧商机", ownerId: "sales" },
		select: { id: true },
	});
	const sample = await db.sample.create({
		data: {
			companyId: "customer-two",
			dealId: deal.id,
			product: "历史样品",
			sampleCost: 100,
			revisions: {
				create: {
					version: 1,
					status: "APPROVED",
					product: "历史样品",
					quantity: 1,
				},
			},
		},
	});
	await db.deal.delete({ where: { id: deal.id } });
	const detail = await service.detail("sales", sample.id);
	expect(detail.dealId).toBeNull();
	expect(detail.companyId).toBe("customer-two");
	expect(detail.revisions[0]?.confirmedAt).toBeNull();
	expect(await db.receipt.count({ where: { sampleId: sample.id } })).toBe(0);
});
