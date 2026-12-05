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
import { mailResearchHistoryInput } from "../src/mail/mail-customer.contracts";
import { MailCustomerService } from "../src/mail/mail-customer.service";
import { MailContactsService } from "../src/mail-contacts/mail-contacts.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

let restoreWorkspace: (() => Promise<void>) | undefined;
const enabled =
	isOwnedTestDatabase() || process.env.RUN_MAIL_SALES_INTEGRATION === "1";
const prefix = `mail-actions-${randomUUID()}`;
const owner = `${prefix}-owner`,
	other = `${prefix}-other`;
const threads: string[] = [],
	companies: string[] = [];
const service = new MailCustomerService(db);
const oldSecret = process.env.AGENT_BRIDGE_SECRET;
async function thread(userId = owner, email = `${randomUUID()}@example.test`) {
	const row = await db.emailThread.create({
		data: {
			rootMessageId: randomUUID(),
			subject: prefix,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
			messageCount: 1,
			messages: {
				create: {
					rfcMessageId: `${randomUUID()}@example.test`,
					direction: "INBOUND",
					fromEmail: email,
					fromName: "Fixture",
					recipients: [],
					sentAt: new Date(),
					syncedByUserId: userId,
				},
			},
		},
	});
	threads.push(row.id);
	return { id: row.id, email };
}
async function company() {
	const row = await db.company.create({
		data: { name: `${prefix}-${randomUUID()}`, ownerId: owner },
	});
	companies.push(row.id);
	return row;
}
const fields = {
	companyName: "Fixture",
	country: "美国",
	phoneCode: "+1",
	phone: "2025550100",
	contactEmail: "fixture@example.test",
	website: "https://example.com",
};
describe.skipIf(!enabled)("mail customer actions", () => {
	beforeAll(async () => {
		if (
			!isOwnedTestDatabase() &&
			new URL(process.env.DATABASE_URL ?? "").pathname !==
				"/crm_ingcho_preview_view_86b1264bc6b281e0"
		)
			throw Error("Preview required");
		if (isOwnedTestDatabase())
			restoreWorkspace = await createOwnedCustomerWorkspace();
		for (const id of [owner, other]) {
			await db.user.create({
				data: { id, name: "Mail action fixture", email: `${id}@example.test` },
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
	afterEach(() => {
		mock.restore();
		if (oldSecret === undefined) delete process.env.AGENT_BRIDGE_SECRET;
		else process.env.AGENT_BRIDGE_SECRET = oldSecret;
	});
	afterAll(async () => {
		await db.activity.deleteMany({ where: { emailThreadId: { in: threads } } });
		await db.emailThread.deleteMany({ where: { id: { in: threads } } });
		await db.contact.deleteMany({ where: { companyId: { in: companies } } });
		await db.company.deleteMany({ where: { id: { in: companies } } });
		await db.user.deleteMany({ where: { id: { in: [owner, other] } } });
		await restoreWorkspace?.();
	});
	test("add to company creates contact and links selected thread atomically", async () => {
		const source = await thread(),
			target = await company();
		const result = await service.link(
			{
				threadId: source.id,
				kind: "company",
				targetId: target.id,
				name: "Fixture",
				email: source.email,
			},
			owner,
		);
		expect(
			(await db.emailThread.findUniqueOrThrow({ where: { id: source.id } }))
				.contactId,
		).toBe(result.contactId);
		expect(
			(await db.contact.findUniqueOrThrow({ where: { id: result.contactId } }))
				.companyId,
		).toBe(target.id);
		await expect(
			service.link(
				{
					threadId: source.id,
					kind: "company",
					targetId: target.id,
					name: "Fixture",
					email: source.email,
				},
				owner,
			),
		).rejects.toThrow("已关联");
		expect(await db.contact.count({ where: { companyId: target.id } })).toBe(1);
	});
	test("match existing contact does not change its email or create another contact", async () => {
		const source = await thread(),
			target = await company();
		const contact = await db.contact.create({
			data: {
				companyId: target.id,
				ownerId: owner,
				firstName: "Existing",
				email: "existing@example.test",
			},
		});
		await service.link(
			{
				threadId: source.id,
				kind: "contact",
				targetId: contact.id,
				name: "Fixture",
				email: source.email,
			},
			owner,
		);
		expect(
			(await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).email,
		).toBe("existing@example.test");
		expect(
			(await db.emailThread.findUniqueOrThrow({ where: { id: source.id } }))
				.contactId,
		).toBe(contact.id);
		expect(await db.contact.count({ where: { companyId: target.id } })).toBe(1);
	});
	test("foreign mailbox and forbidden target cannot link or research", async () => {
		const foreign = await thread(other),
			target = await company();
		await expect(service.researchSource(foreign.id, owner)).rejects.toThrow(
			"无权",
		);
		await expect(
			service.link(
				{
					threadId: foreign.id,
					kind: "company",
					targetId: target.id,
					name: "Fixture",
					email: foreign.email,
				},
				owner,
			),
		).rejects.toThrow("无权");
		const source = await thread();
		spyOn(AccessService.prototype, "scope").mockResolvedValue({
			id: { in: [] },
		});
		await expect(
			service.link(
				{
					threadId: source.id,
					kind: "company",
					targetId: target.id,
					name: "Fixture",
					email: source.email,
				},
				owner,
			),
		).rejects.toThrow("无权");
		expect(await db.contact.count({ where: { companyId: target.id } })).toBe(0);
	});
	test("research saves fields without provider, survives same sender switch, rejects stale update", async () => {
		delete process.env.AGENT_BRIDGE_SECRET;
		const source = await thread(),
			next = await thread(owner, source.email);
		const result = await service.saveResearch(
			{ threadId: source.id, fields, version: 0, requestId: randomUUID() },
			owner,
		);
		expect(result.status).toBe("failed");
		expect(result.fields).toEqual(fields);
		expect((await service.researchSource(next.id, owner)).version).toBe(1);
		await expect(
			service.saveResearch(
				{ threadId: source.id, fields, version: 0, requestId: randomUUID() },
				owner,
			),
		).rejects.toThrow("已更新");
	});
	test("research is manual, validates real service output, persists and deduplicates a retry", async () => {
		process.env.AGENT_BRIDGE_SECRET = "test-only";
		const source = await thread();
		const report = {
			report: {
				summary: "Test report",
				products: "",
				market: "",
				evidence: "Test source",
			},
			sources: [{ title: "Example", url: "https://example.com" }],
			provider: "test",
		};
		const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json(report),
		);
		await service.researchSource(source.id, owner);
		expect(fetcher).toHaveBeenCalledTimes(0);
		const input = {
			threadId: source.id,
			fields,
			version: 0,
			requestId: randomUUID(),
		};
		const result = await service.saveResearch(input, owner);
		expect(result.status).toBe("succeeded");
		expect(result.result).toEqual(report);
		await service.saveResearch(input, owner);
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect((await service.researchSource(source.id, owner)).result).toEqual(
			report,
		);
	});
	test("address book retains phone and notes when legacy editor omits them", async () => {
		const book = new MailContactsService(db);
		const row = await book.save(
			{
				scope: "PERSONAL",
				name: "Fixture",
				email: `${prefix}@example.test`,
				groupName: "",
				phoneCode: "+1",
				phone: "2025550100",
				notes: "fixture notes",
			},
			owner,
		);
		await book.save(
			{
				id: row.id,
				version: 1,
				scope: "PERSONAL",
				name: "Updated",
				email: `${prefix}@example.test`,
				groupName: "",
			},
			owner,
		);
		const saved = await db.mailAddressBookEntry.findUniqueOrThrow({
			where: { id: row.id },
		});
		expect(saved.phone).toBe("2025550100");
		expect(saved.notes).toBe("fixture notes");
	});
	test("structured research survives reload and same correspondent but never leaks to another mail", async () => {
		process.env.AGENT_BRIDGE_SECRET = "test-only";
		const source = await thread(),
			same = await thread(owner, source.email),
			different = await thread();
		const profile = {
			companyName: "Example",
			country: "",
			website: "https://example.com",
			contactName: "",
			contactEmail: "",
			phone: "",
			position: "",
			contactSocials: [],
			companySocials: [],
			employees: "",
			annualSales: "",
			trade: "",
			imports: "",
			exports: "",
			exhibitions: "",
			keyContacts: "",
			contactEvidence: "Not verified",
			companyEvidence: "Public source",
			tags: ["Supplier"],
		};
		const report = {
			report: {
				summary: "Example",
				products: "Product",
				market: "",
				evidence: "Public only",
				profile,
			},
			sources: [{ title: "Official", url: "https://example.com" }],
			provider: "test",
		};
		const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json(report),
		);
		const saved = await service.saveResearch(
			{ threadId: source.id, fields, version: 0, requestId: randomUUID() },
			owner,
		);
		expect(saved.result).toEqual(report);
		expect(saved.generatedAt).toBeTruthy();
		expect((await service.researchSource(source.id, owner)).result).toEqual(
			report,
		);
		expect((await service.researchSource(same.id, owner)).result).toEqual(
			report,
		);
		expect(
			(await service.researchSource(different.id, owner)).result,
		).toBeNull();
		expect(fetcher).toHaveBeenCalledTimes(1);
	});
	test("regeneration retains completed snapshots during work and failure, then appends a new result", async () => {
		process.env.AGENT_BRIDGE_SECRET = "test-only";
		const source = await thread(),
			same = await thread(owner, source.email),
			otherMail = await thread();
		const firstReport = {
			report: {
				summary: "First verified result",
				products: "First product",
				market: "",
				evidence: "First source",
			},
			sources: [{ title: "First", url: "https://example.com/first" }],
			provider: "test",
		};
		const secondReport = {
			...firstReport,
			report: { ...firstReport.report, summary: "Second verified result" },
		};
		const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json(firstReport),
		);
		const firstInput = {
			threadId: source.id,
			fields,
			version: 0,
			requestId: randomUUID(),
		};
		const first = await service.saveResearch(firstInput, owner);
		let release: ((response: Response) => void) | undefined;
		let started: (() => void) | undefined;
		const ready = new Promise<void>((resolve) => {
			started = resolve;
		});
		fetcher.mockImplementationOnce(
			Object.assign(
				() => {
					started?.();
					return new Promise<Response>((resolve) => {
						release = resolve;
					});
				},
				{ preconnect: fetch.preconnect },
			),
		);
		const failedInput = {
			threadId: source.id,
			fields: { ...fields, companyName: "Changed source" },
			version: 1,
			requestId: randomUUID(),
		};
		const pending = service.saveResearch(failedInput, owner);
		await ready;
		const running = await service.researchSource(same.id, owner);
		expect(running.status).toBe("running");
		expect(running.result).toEqual(firstReport);
		expect(running.generatedAt).toBe(first.generatedAt);
		expect(running.resultFields).toEqual(fields);
		await expect(
			service.saveResearch(
				{ ...failedInput, version: 2, requestId: randomUUID() },
				owner,
			),
		).rejects.toThrow("正在进行");
		release?.(
			Response.json({ error: "Provider unavailable" }, { status: 503 }),
		);
		const failed = await pending;
		expect(failed.status).toBe("failed");
		expect(failed.result).toEqual(firstReport);
		fetcher.mockResolvedValueOnce(Response.json(secondReport));
		const latest = await service.saveResearch(
			{ ...failedInput, version: 2, requestId: randomUUID() },
			owner,
		);
		expect(latest.result).toEqual(secondReport);
		expect(latest.resultVersion).toBe(3);
		const history = await service.researchHistory(
			mailResearchHistoryInput.parse({
				threadId: same.id,
				direction: "forward",
			}),
			owner,
		);
		expect(history.items.map((row) => row.status)).toEqual([
			"succeeded",
			"failed",
			"succeeded",
		]);
		expect(history.items[2]?.fields).toEqual(fields);
		expect(history.items[2]?.result).toEqual(firstReport);
		expect(history.items[1]?.fields?.companyName).toBe("Changed source");
		await service.saveResearch(firstInput, owner);
		expect(fetcher).toHaveBeenCalledTimes(3);
		expect(
			(await service.researchHistory({ threadId: otherMail.id }, owner)).items,
		).toEqual([]);
		await expect(
			service.researchHistory({ threadId: source.id }, other),
		).rejects.toThrow("无权");
	});
});
