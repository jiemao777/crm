import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { salesOrderDocumentSnapshot } from "../src/deals/sales-order-document-snapshot";
import {
	guardOrderSampleCreditsForChange,
	replaceOrderSampleCreditRequests,
} from "../src/receipts/order-sample-credits";
import { receiptCreateInput } from "../src/receipts/receipts.contracts";
import { ReceiptsService } from "../src/receipts/receipts.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid.invalid");
if (
	url.hostname !== "127.0.0.1" ||
	url.port !== "55796" ||
	url.pathname !== "/sample_fee_credit_integration_20261201"
)
	requireOwnedMailDatabase();

test("样品费分次实收、按订单核销、部分撤销并保留原到账", async () => {
	const suffix = randomUUID();
	const actor = `sample-finance-${suffix}`;
	const date = "2026-11-28";
	const receipts = new ReceiptsService(db, new AccessService(db));
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			slug: "sample-finance-test",
			name: "Test",
			createdAt: new Date(),
		},
	});
	await db.user.create({
		data: { id: actor, name: "Finance", email: `${actor}@example.test` },
	});
	await db.member.create({
		data: {
			id: actor,
			userId: actor,
			organizationId: WORKSPACE_ID,
			role: "admin",
			createdAt: new Date(),
		},
	});
	const company = await db.company.create({
		data: { name: `样品客户-${suffix}`, ownerId: actor, poolState: "PRIVATE" },
	});
	const sample = await db.sample.create({
		data: {
			companyId: company.id,
			product: "测试样品",
			sampleCost: "42",
			currency: "USD",
		},
	});
	const fund = await db.fundAccount.create({
		data: {
			name: suffix,
			normalizedName: suffix,
			holder: "Test",
			bank: "Test",
			number: "1",
		},
	});
	const createOrder = (number: string) =>
		db.salesOrder.create({
			data: {
				orderNumber: `${number}-${suffix}`,
				companyId: company.id,
				currency: "USD",
				totalAmount: "1000",
				approvalState: "APPROVED",
				status: "DRAFT",
			},
		});
	const one = await createOrder("SO1");
	const two = await createOrder("SO2");
	const generic = (amount: string, requestKey?: string) =>
		receiptCreateInput.parse({
			companyId: company.id,
			receiptDate: requestKey ? "2026-11-27" : date,
			currency: "USD",
			amount,
			fundAccountId: fund.id,
			...(requestKey ? { requestKey, sampleId: sample.id } : {}),
		});
	const request = async (orderId: string, amount: string) => {
		await db.$transaction((tx) =>
			replaceOrderSampleCreditRequests(tx, actor, {
				orderId,
				companyId: company.id,
				currency: "USD",
				sampleCreditRequests: [{ sampleId: sample.id, amount }],
			}),
		);
		return db.sampleFeeCreditRequest.findFirstOrThrow({
			where: { salesOrderId: orderId, status: "PENDING" },
		});
	};
	try {
		expect(await receipts.sampleFeeDetail(actor, sample.id)).toMatchObject({
			legacyAmount: "42",
			received: "0",
			available: "0",
		});
		await receipts.configureSampleFee(actor, {
			sampleId: sample.id,
			version: 1,
			feeAmount: "100",
			feeCurrency: "USD",
			feeCreditEligible: true,
		});
		const input = generic("30", randomUUID());
		const [part, retried] = await Promise.all([
			receipts.create(actor, input),
			receipts.create(actor, input),
		]);
		expect(retried.id).toBe(part.id);
		const balance = await receipts.create(actor, generic("70"));
		await receipts.linkSampleReceipt(actor, {
			id: balance.id,
			sampleId: sample.id,
			version: balance.version,
		});
		expect(await receipts.sampleFeeDetail(actor, sample.id)).toMatchObject({
			received: "100",
			outstanding: "0",
			available: "100",
		});
		const first = await request(one.id, "60");
		const second = await request(two.id, "60");
		await expect(receipts.fulfillSampleFeeCredit(actor, first)).rejects.toThrow(
			"可核销状态",
		);
		await db.salesOrder.updateMany({
			where: { id: { in: [one.id, two.id] } },
			data: { status: "CONFIRMED" },
		});
		const results = await Promise.allSettled([
			receipts.fulfillSampleFeeCredit(actor, first),
			receipts.fulfillSampleFeeCredit(actor, second),
		]);
		expect(results.map((row) => row.status).sort()).toEqual([
			"fulfilled",
			"rejected",
		]);
		const winner = await db.sampleFeeCreditRequest.findFirstOrThrow({
			where: { sampleId: sample.id, status: "APPLIED" },
			include: { allocations: true },
		});
		expect(
			await receipts.fulfillSampleFeeCredit(actor, {
				id: winner.id,
				version: 1,
			}),
		).toEqual({ id: winner.id, version: winner.version });
		expect(await receipts.sampleFeeDetail(actor, sample.id)).toMatchObject({
			received: "100",
			applied: "60",
			available: "40",
		});
		expect(
			await db.financeReceivable
				.findUnique({ where: { id: winner.salesOrderId } })
				.then((row) => row?.outstanding.toString()),
		).toBe("940");
		const pi = await salesOrderDocumentSnapshot(db, actor, winner.salesOrderId);
		expect(pi.snapshot.order).toMatchObject({
			totalAmount: "1000.00",
			sampleFeeApplied: "60.00",
			outstandingAmount: "940.00",
		});
		const payments = await db.payment.findMany({
			where: { orderId: winner.salesOrderId },
			select: { amount: true, notes: true, receivedAt: true },
			orderBy: { receivedAt: "asc" },
		});
		expect(payments.map((row) => row.amount.toString())).toEqual(["30", "30"]);
		expect(payments.every((row) => row.notes === "样品费转入")).toBe(true);
		expect(
			payments.map((row) => row.receivedAt?.toISOString().slice(0, 10)),
		).toEqual(["2026-11-27", date]);
		await expect(
			db.$transaction((tx) =>
				guardOrderSampleCreditsForChange(tx, actor, {
					orderId: winner.salesOrderId,
					cancel: true,
				}),
			),
		).rejects.toThrow("撤销样品费抵扣");
		const reversed = await receipts.reverseSampleFeeCredit(actor, {
			id: winner.id,
			version: winner.version,
			allocationId: winner.allocations[0]!.id,
			reason: "撤回其中一笔",
		});
		expect(await receipts.sampleFeeDetail(actor, sample.id)).toMatchObject({
			received: "100",
			applied: "30",
			available: "70",
		});
		expect(
			await db.financeReceivable
				.findUnique({ where: { id: winner.salesOrderId } })
				.then((row) => row?.outstanding.toString()),
		).toBe("970");
		await receipts.reverseSampleFeeCredit(actor, {
			id: winner.id,
			version: reversed.version,
			allocationId: winner.allocations[1]!.id,
			reason: "撤回余款",
		});
		expect(await receipts.sampleFeeDetail(actor, sample.id)).toMatchObject({
			received: "100",
			applied: "0",
			available: "100",
		});
		expect(pi.snapshot.order.sampleFeeApplied).toBe("60.00");
		expect(
			(await salesOrderDocumentSnapshot(db, actor, winner.salesOrderId))
				.snapshot.order.sampleFeeApplied,
		).toBeUndefined();
	} finally {
		await db.receiptAllocation.deleteMany({
			where: { receipt: { sampleId: sample.id } },
		});
		await db.receipt.deleteMany({ where: { companyId: company.id } });
		await db.sampleFeeCreditRequest.deleteMany({
			where: { sampleId: sample.id },
		});
		await db.company.delete({ where: { id: company.id } });
		await db.fundAccount.delete({ where: { id: fund.id } });
		await db.accessAudit.deleteMany({ where: { actorId: actor } });
		await db.member.deleteMany({ where: { userId: actor } });
		await db.user.delete({ where: { id: actor } });
	}
});
