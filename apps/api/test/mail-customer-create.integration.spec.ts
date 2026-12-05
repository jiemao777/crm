import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	mock,
	spyOn,
	test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { CompaniesService } from "../src/companies/companies.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

let restoreWorkspace: (() => Promise<void>) | undefined;
const enabled =
	isOwnedTestDatabase() || process.env.RUN_MAIL_SALES_INTEGRATION === "1";
const prefix = `mail-create-${randomUUID()}`;
const owner = `${prefix}-owner`;
const other = `${prefix}-other`;
const companyIds: string[] = [];
const threadIds: string[] = [];
const service = new CompaniesService(
	db,
	{ contactCreated: async () => {}, companyCreated: async () => {} } as never,
	{} as never,
	{ backfill: async () => {} } as never,
	new ActivityStampService(db),
	{} as never,
);

async function thread(userId: string, email: string) {
	const row = await db.emailThread.create({
		data: {
			rootMessageId: `${prefix}-${randomUUID()}`,
			subject: "Customer drawer fixture",
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
			messageCount: 1,
			messages: {
				create: {
					rfcMessageId: `${prefix}-${randomUUID()}@example.test`,
					direction: "INBOUND",
					fromEmail: email,
					fromName: "Drawer Fixture",
					recipients: [],
					sentAt: new Date(),
					syncedByUserId: userId,
				},
			},
		},
	});
	threadIds.push(row.id);
	return row.id;
}
const input = (threadId: string, email: string, rebuildHistory: boolean) => ({
	name: `${prefix}-${randomUUID()}`,
	ownerId: owner,
	country: "US",
	mailContext: { threadId, rebuildHistory },
	contacts: [{ firstName: "Drawer", lastName: "Fixture", email }],
});

describe.skipIf(!enabled)("mail customer drawer creation", () => {
	let cleanupAllowed = false;
	beforeAll(async () => {
		const database = URL.parse(process.env.DATABASE_URL ?? "");
		if (
			!isOwnedTestDatabase() &&
			(!database ||
				!["postgres:", "postgresql:"].includes(database.protocol) ||
				!["127.0.0.1", "localhost", "[::1]"].includes(database.hostname) ||
				!/^\/crm_mail_customer_inline_test(?:_\d{8})?$/.test(
					database.pathname,
				) ||
				["host", "hostaddr", "database", "dbname"].some((key) =>
					database.searchParams.has(key),
				))
		)
			throw Error(
				"A dedicated loopback CRM mail customer test database is required",
			);
		cleanupAllowed = true;
		if (isOwnedTestDatabase())
			restoreWorkspace = await createOwnedCustomerWorkspace();
		for (const id of [owner, other]) {
			await db.user.create({
				data: { id, name: "Drawer fixture", email: `${id}@example.test` },
			});
			await db.member.create({
				data: {
					id: randomUUID(),
					userId: id,
					organizationId: WORKSPACE_ID,
					role: "owner",
					createdAt: new Date(),
				},
			});
		}
	});
	afterEach(() => mock.restore());
	afterAll(async () => {
		if (!cleanupAllowed) return;
		await db.activity.deleteMany({
			where: { emailThreadId: { in: threadIds } },
		});
		await db.emailThread.deleteMany({ where: { id: { in: threadIds } } });
		await db.contact.deleteMany({ where: { companyId: { in: companyIds } } });
		await db.company.deleteMany({ where: { id: { in: companyIds } } });
		await db.user.deleteMany({ where: { id: { in: [owner, other] } } });
		await restoreWorkspace?.();
	});
	function allow() {
		spyOn(AccessService.prototype, "assert").mockResolvedValue({
			enabled: true,
		} as never);
	}
	test("assigned website forms file the body email and reject a former owner with an independent mail copy", async () => {
		const email = `${randomUUID()}@example.test`;
		const threadId = await thread(owner, "website@example.test");
		const message = await db.emailMessage.findFirstOrThrow({
			where: { threadId },
		});
		await db.emailMessageSync.create({
			data: {
				messageId: message.id,
				userId: other,
				source: "fixture-owner",
				inbox: true,
			},
		});
		await db.websiteInquiry.create({
			data: {
				messageId: message.id,
				sourceOwnerId: owner,
				template: "CONTACT",
				request: "Request",
				receivedAt: new Date(),
				status: "ASSIGNED",
				ownerId: owner,
				customerEmail: email,
			},
		});
		const data = {
			...input(threadId, email, false),
			mailContext: {
				threadId,
				rebuildHistory: false,
				source: { messageId: message.id, email },
			},
		};
		await expect(
			service.create({ ...data, ownerId: other }, other),
		).rejects.toThrow("询盘归属");
		const company = await service.create(data, owner);
		companyIds.push(company.id);
		const form = await db.websiteInquiry.findUniqueOrThrow({
			where: { messageId: message.id },
		});
		expect(form.linkedCompanyId).toBe(company.id);
		expect(form.status).toBe("ASSIGNED");
		expect(
			(await db.emailThread.findUniqueOrThrow({ where: { id: threadId } }))
				.companyId,
		).toBe(company.id);
	});
	test("history off links only selected thread and persists contact and activity", async () => {
		allow();
		const email = `${randomUUID()}@example.test`;
		const current = await thread(owner, email),
			history = await thread(owner, email);
		const company = await service.create(input(current, email, false), owner);
		companyIds.push(company.id);
		const saved = await db.emailThread.findUniqueOrThrow({
			where: { id: current },
		});
		expect(saved.companyId).toBe(company.id);
		expect(saved.contactId).not.toBeNull();
		expect(
			(await db.contact.findUniqueOrThrow({ where: { id: saved.contactId! } }))
				.email,
		).toBe(email);
		expect(
			(
				await db.activity.findUniqueOrThrow({
					where: { emailThreadId: current },
				})
			).companyId,
		).toBe(company.id);
		expect(
			(await db.emailThread.findUniqueOrThrow({ where: { id: history } }))
				.companyId,
		).toBeNull();
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: company.id } }))
				.lastActivityAt,
		).not.toBeNull();
	});
	test("history on links own history and excludes another mailbox", async () => {
		allow();
		const email = `${randomUUID()}@example.test`;
		const current = await thread(owner, email),
			history = await thread(owner, email),
			foreign = await thread(other, email);
		const company = await service.create(input(current, email, true), owner);
		companyIds.push(company.id);
		expect(
			(await db.emailThread.findUniqueOrThrow({ where: { id: history } }))
				.companyId,
		).toBe(company.id);
		expect(
			(await db.emailThread.findUniqueOrThrow({ where: { id: foreign } }))
				.companyId,
		).toBeNull();
	});
	test("stale second creation rejects without leaving an extra company", async () => {
		allow();
		const email = `${randomUUID()}@example.test`;
		const current = await thread(owner, email);
		const company = await service.create(input(current, email, false), owner);
		companyIds.push(company.id);
		const retry = input(current, email, false);
		await expect(service.create(retry, owner)).rejects.toThrow(
			"邮件已关联客户",
		);
		expect(await db.company.count({ where: { name: retry.name } })).toBe(0);
	});
	test("another mailbox and denied intake cannot create a customer", async () => {
		allow();
		const email = `${randomUUID()}@example.test`;
		const foreign = await thread(other, email);
		const denied = input(foreign, email, true);
		await expect(service.create(denied, owner)).rejects.toThrow("找不到可建档");
		expect(await db.company.count({ where: { name: denied.name } })).toBe(0);
		mock.restore();
		spyOn(AccessService.prototype, "assert").mockRejectedValue(
			Error("Permission denied"),
		);
		await expect(
			service.create(input(foreign, email, false), owner),
		).rejects.toThrow("Permission denied");
	});
	test("two explicitly chosen recipients can be filed without changing the first thread or its activity", async () => {
		allow();
		const first = `first-${randomUUID()}@example.test`;
		const second = `second-${randomUUID()}@example.test`;
		const current = await thread(owner, `${owner}@example.test`);
		const message = await db.emailMessage.findFirstOrThrow({
			where: { threadId: current },
		});
		await db.emailMessage.update({
			where: { id: message.id },
			data: {
				direction: "OUTBOUND",
				recipients: [
					{ email: first, kind: "to" },
					{ email: second, kind: "to" },
				],
			},
		});
		const sourceInput = (email: string) => {
			const payload = input(current, email, true);
			return {
				...payload,
				mailContext: {
					...payload.mailContext,
					source: { messageId: message.id, email },
				},
			};
		};
		const primary = await service.create(sourceInput(first), owner);
		companyIds.push(primary.id);
		const activity = await db.activity.findUniqueOrThrow({
			where: { emailThreadId: current },
		});
		const concurrent = await Promise.allSettled([
			service.create(sourceInput(second), owner),
			service.create(sourceInput(second), owner),
		]);
		const created = concurrent.filter(
			(result) => result.status === "fulfilled",
		);
		companyIds.push(...created.map((result) => result.value.id));
		expect(created).toHaveLength(1);
		expect(
			(await db.emailThread.findUniqueOrThrow({ where: { id: current } }))
				.companyId,
		).toBe(primary.id);
		expect(
			await db.activity.findUniqueOrThrow({
				where: { emailThreadId: current },
			}),
		).toEqual(activity);
		expect(await db.contact.count({ where: { email: second } })).toBe(1);
		await expect(
			service.create(
				input(current, `${randomUUID()}@example.test`, true),
				owner,
			),
		).rejects.toThrow("邮件已关联客户");
	});
});
