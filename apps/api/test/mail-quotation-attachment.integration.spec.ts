import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	expect,
	mock,
	spyOn,
	test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { type Db, db } from "@crm/db";
import { defaultMailPreferences } from "@crm/db/mail-preferences";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { PDFDocument } from "pdf-lib";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import * as pdf from "../src/deals/sales-order-document-pdf";
import { EmailDraftService } from "../src/google/email-draft.service";
import {
	MailComposeService,
	startComposeInput,
} from "../src/google/mail-compose.service";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const run = `quotation-mail-${randomUUID()}`;
const actor = `${run}-actor`;
const foreign = `${run}-foreign`;
const role = `${run}-role`;
const company = `${run}-company`;
const contact = `${run}-contact`;
const inquiry = `${run}-inquiry`;
const quotation = `${run}-quotation`;
const account = `${run}-account`;
const updatedAt = "2026-10-13T10:00:00.000Z";
const grants = [
	{ resource: "company", action: "read", scope: "own" },
	{ resource: "contact", action: "read", scope: "own" },
	...["create", "read", "update", "send"].map((action) => ({
		resource: "mail",
		action,
		scope: "own",
	})),
];
let cleanWorkspace: (() => Promise<void>) | undefined;
let syntheticPdf: Awaited<ReturnType<typeof pdf.convertSalesOrderDocumentPdf>>;
const guarded = accessDatabase(db);
function composer(database: Db = guarded) {
	const library = new MailLibraryService(database);
	return new MailComposeService(
		database,
		new EmailDraftService(database, {} as never, {} as never),
		library,
		new MailSettingsService(database, library),
	);
}
async function start(overrides: object = {}, service = composer()) {
	const input = startComposeInput.parse({
		mode: "NEW",
		quotation: { id: quotation, version: 1, updatedAt },
		...overrides,
	});
	const context = await new AccessService(guarded).requestContext(
		actor,
		"google.startCompose",
		true,
	);
	return context
		? withAccess(context, () => service.start(input, actor))
		: service.start(input, actor);
}
async function noDraft() {
	expect(await db.emailDraft.count({ where: { userId: actor } })).toBe(0);
	expect(
		await db.emailDraftAttachment.count({
			where: { draft: { userId: actor } },
		}),
	).toBe(0);
	expect(await db.emailSendAttempt.count({ where: { userId: actor } })).toBe(0);
}
beforeAll(async () => {
	cleanWorkspace = await createOwnedCustomerWorkspace();
	await db.accessPolicy.update({
		where: { id: WORKSPACE_ID },
		data: { enabled: true },
	});
	await db.accessRole.create({ data: { id: role, name: role, grants } });
	for (const userId of [actor, foreign]) {
		await db.user.create({
			data: { id: userId, name: userId, email: `${userId}@example.test` },
		});
		await db.member.create({
			data: {
				id: userId,
				userId,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId, roleIds: [role] } });
		await db.company.create({
			data: { id: `${userId}-company`, name: "Foreign", ownerId: userId },
		});
	}
	await db.company.create({
		data: { id: company, name: "验证客户 马来西亚", ownerId: actor },
	});
	await db.contact.create({
		data: {
			id: contact,
			companyId: company,
			ownerId: actor,
			firstName: "测试联系人",
			email: "Buyer@Example.test",
		},
	});
	await db.deal.create({
		data: {
			id: inquiry,
			companyId: company,
			ownerId: actor,
			name: "Owned inquiry",
			contacts: { create: { contactId: contact } },
		},
	});
	await db.quotation.create({
		data: {
			id: quotation,
			companyId: company,
			quoteNumber: "Q/验证-100",
			dealId: inquiry,
			version: 1,
			updatedAt: new Date(updatedAt),
			currency: "USD",
			subtotal: "31.25",
			total: "31.25",
			incoterm: "FOB",
			originPort: "上海",
			destinationPort: "Seattle",
			paymentTerms: "30% deposit",
			leadTimeDays: 0,
			validUntil: new Date("2026-12-31T00:00:00Z"),
			notes:
				'真实保存的中文备注；不得生成历史或执行公式 =HYPERLINK("https://example.test")',
			items: {
				create: {
					productName: "不锈钢接头",
					sku: "SKU-OWNED",
					specification: "316 stainless steel / 中文规格",
					quantity: "2.500",
					unit: "PCS",
					unitPrice: "12.50",
					lineTotal: "31.25",
				},
			},
		},
	});
	await db.deal.create({
		data: {
			id: `${foreign}-inquiry`,
			companyId: `${foreign}-company`,
			ownerId: foreign,
			name: "Unreadable inquiry",
		},
	});
	await db.quotation.create({
		data: {
			id: `${foreign}-quotation`,
			companyId: `${foreign}-company`,
			quoteNumber: `${run}-foreign`,
			dealId: `${foreign}-inquiry`,
			version: 1,
			updatedAt: new Date(updatedAt),
		},
	});
	await db.mailboxAccount.create({
		data: {
			id: account,
			userId: actor,
			provider: "IMAP",
			email: "sender@example.test",
			smtpHost: "smtp.example.invalid",
			encryptedPassword: "unused-fixture",
		},
	});
	await db.mailPreference.create({
		data: {
			userId: actor,
			settings: {
				defaults: {
					...defaultMailPreferences(),
					defaultSenderMailboxAccountId: account,
				},
				accounts: {},
			},
		},
	});
	const document = await PDFDocument.create();
	document.addPage([595, 842]);
	syntheticPdf = Buffer.from(await document.save());
});
beforeEach(async () => {
	await db.emailDraft.deleteMany({ where: { userId: actor } });
	await db.quotation.update({
		where: { id: quotation },
		data: {
			updatedAt: new Date(updatedAt),
			notes:
				'真实保存的中文备注；不得生成历史或执行公式 =HYPERLINK("https://example.test")',
		},
	});
	await db.contact.update({
		where: { id: contact },
		data: { email: "Buyer@Example.test" },
	});
	await db.company.update({
		where: { id: company },
		data: { poolState: "PRIVATE", ownerId: actor, poolEnteredAt: null },
	});
	await db.accessRole.update({ where: { id: role }, data: { grants } });
});
afterEach(() => mock.restore());
afterAll(async () => {
	await db.emailDraft.deleteMany({ where: { userId: actor } });
	await db.company.deleteMany({
		where: { id: { in: [company, `${actor}-company`, `${foreign}-company`] } },
	});
	await db.accessAudit.deleteMany({
		where: { actorId: { in: [actor, foreign] } },
	});
	await db.accessMember.deleteMany({
		where: { userId: { in: [actor, foreign] } },
	});
	await db.accessRole.delete({ where: { id: role } });
	await db.user.deleteMany({ where: { id: { in: [actor, foreign] } } });
	expect(await db.emailDraft.count({ where: { userId: actor } })).toBe(0);
	expect(
		await db.quotation.count({
			where: { id: { in: [quotation, `${foreign}-quotation`] } },
		}),
	).toBe(0);
	await cleanWorkspace?.();
	await db.$disconnect();
});

test("creates a persisted PDF from the actual Unicode quotation without sending or marking it sent", async () => {
	expect(await pdf.salesOrderPdfConversionReady()).toBe(true);
	const result = await start();
	expect(result.draft.subject).toBe("Quotation Q/验证-100 — Owned inquiry");
	expect(result.draft.to).toEqual([
		{ email: "buyer@example.test", name: "测试联系人" },
	]);
	expect(result.draft.body).toContain("不锈钢接头");
	expect(result.draft.body).toContain("Lead time: 0 days");
	expect(result.draft.body).toContain("USD 31.25");
	expect(result.draft.senderAccountId).toBe(account);
	expect(result.draft.attachments).toHaveLength(1);
	const attachment = await db.emailDraftAttachment.findFirstOrThrow({
		where: { draftId: result.draft.id },
	});
	expect(attachment.filename).toBe("Q_验证-100-v1.pdf");
	expect(attachment.mimeType).toBe("application/pdf");
	const content = Buffer.from(attachment.content);
	expect(attachment.size).toBe(content.length);
	expect(content.subarray(0, 5).toString()).toBe("%PDF-");
	expect((await PDFDocument.load(content)).getPageCount()).toBeGreaterThan(0);
	const evidenceDirectory = new URL("../../../.scratch/", import.meta.url);
	await mkdir(evidenceDirectory, { recursive: true });
	await writeFile(
		new URL("codex-goal-quotation-owned.pdf", evidenceDirectory),
		content,
	);
	expect(
		(await db.quotation.findUniqueOrThrow({ where: { id: quotation } })).status,
	).toBe("DRAFT");
	expect(
		(await db.quotation.findUniqueOrThrow({ where: { id: quotation } })).sentAt,
	).toBeNull();
	expect(await db.emailSendAttempt.count({ where: { userId: actor } })).toBe(0);
	expect(await db.activity.count({ where: { dealId: inquiry } })).toBe(0);
}, 90_000);

test("rejects another owner's quotation and stale content before PDF conversion", async () => {
	const conversion = spyOn(
		pdf,
		"convertSalesOrderDocumentPdf",
	).mockResolvedValue(syntheticPdf);
	await expect(
		start({ quotation: { id: `${foreign}-quotation`, version: 1, updatedAt } }),
	).rejects.toThrow("报价不存在");
	await expect(
		start({
			quotation: {
				id: quotation,
				version: 1,
				updatedAt: "2026-10-12T10:00:00.000Z",
			},
		}),
	).rejects.toThrow("报价已被修改");
	expect(conversion).not.toHaveBeenCalled();
	await noDraft();
});

test("does not permit caller-supplied content or attachments in a reply", async () => {
	expect(
		startComposeInput.safeParse({
			mode: "NEW",
			quotation: { id: quotation, version: 1, updatedAt },
			initialMessage: { to: [], subject: "Forged", body: "Forged" },
		}).success,
	).toBe(false);
	expect(
		startComposeInput.safeParse({
			mode: "REPLY",
			quotation: { id: quotation, version: 1, updatedAt },
		}).success,
	).toBe(false);
	await noDraft();
});

test("leaves no draft after a converter failure or unavailable capability", async () => {
	spyOn(pdf, "salesOrderPdfConversionReady").mockResolvedValue(false);
	await expect(start()).rejects.toThrow("生成功能当前不可用");
	await noDraft();
	mock.restore();
	spyOn(pdf, "convertSalesOrderDocumentPdf").mockRejectedValue(
		new Error("Owned conversion failure"),
	);
	await expect(start()).rejects.toThrow("Owned conversion failure");
	await noDraft();
});

test("rechecks changed quotation data and recipients after generating the PDF", async () => {
	spyOn(pdf, "convertSalesOrderDocumentPdf").mockImplementation(async () => {
		await db.quotation.update({
			where: { id: quotation },
			data: { notes: "Concurrent edit" },
		});
		return syntheticPdf;
	});
	await expect(start()).rejects.toThrow("报价已被修改");
	await noDraft();
	mock.restore();
	await db.quotation.update({
		where: { id: quotation },
		data: { updatedAt: new Date(updatedAt) },
	});
	spyOn(pdf, "convertSalesOrderDocumentPdf").mockImplementation(async () => {
		await db.contact.update({
			where: { id: contact },
			data: { email: "changed@example.test" },
		});
		return syntheticPdf;
	});
	await expect(start()).rejects.toThrow("报价内容或收件人已变更");
	await noDraft();
});

test("rechecks mail creation permission and the private customer boundary before committing", async () => {
	spyOn(pdf, "convertSalesOrderDocumentPdf").mockImplementation(async () => {
		await db.accessRole.update({
			where: { id: role },
			data: {
				grants: grants.filter(
					(grant) => grant.resource !== "mail" || grant.action !== "create",
				),
			},
		});
		return syntheticPdf;
	});
	await expect(start()).rejects.toThrow();
	await noDraft();
	mock.restore();
	await db.accessRole.update({ where: { id: role }, data: { grants } });
	spyOn(pdf, "convertSalesOrderDocumentPdf").mockImplementation(async () => {
		await db.company.update({
			where: { id: company },
			data: { poolState: "PUBLIC", ownerId: null, poolEnteredAt: new Date() },
		});
		return syntheticPdf;
	});
	await expect(start()).rejects.toThrow("报价不存在");
	await noDraft();
});

test("rolls back the draft when attachment persistence fails", async () => {
	spyOn(pdf, "convertSalesOrderDocumentPdf").mockResolvedValue(syntheticPdf);
	const failing = new Proxy(guarded, {
		get(target, key) {
			if (key !== "$transaction") return Reflect.get(target, key);
			return (
				operation: (tx: unknown) => Promise<unknown>,
				options: Parameters<Db["$transaction"]>[1],
			) =>
				target.$transaction(
					(tx) =>
						operation(
							new Proxy(tx, {
								get(transaction, field) {
									if (field !== "emailDraftAttachment")
										return Reflect.get(transaction, field);
									return new Proxy(transaction.emailDraftAttachment, {
										get(delegate, method) {
											if (method !== "create")
												return Reflect.get(delegate, method);
											return async () => {
												throw new Error("Owned attachment persistence failure");
											};
										},
									});
								},
							}),
						),
					options,
				);
		},
	});
	await expect(start({}, composer(failing))).rejects.toThrow(
		"Owned attachment persistence failure",
	);
	await noDraft();
});

test("rejects a quotation whose customer read permission was revoked during conversion", async () => {
	spyOn(pdf, "convertSalesOrderDocumentPdf").mockImplementation(async () => {
		await db.accessRole.update({
			where: { id: role },
			data: { grants: grants.filter((grant) => grant.resource !== "company") },
		});
		return syntheticPdf;
	});
	await expect(start()).rejects.toThrow("报价不存在");
	await noDraft();
});

test("rejects a generated PDF over the existing attachment limit without creating a draft", async () => {
	spyOn(pdf, "convertSalesOrderDocumentPdf").mockResolvedValue(
		Buffer.concat([syntheticPdf, Buffer.alloc(10 * 1024 * 1024)]),
	);
	await expect(start()).rejects.toThrow("10 MB");
	await noDraft();
});
