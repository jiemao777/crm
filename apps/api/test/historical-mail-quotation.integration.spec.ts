import { expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { createDevSession } from "../src/auth/dev-session";
import { EmailDraftService } from "../src/google/email-draft.service";
import {
	MailComposeService,
	startComposeInput,
} from "../src/google/mail-compose.service";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";
import { parseExcelQuotation } from "../src/quotations/excel-quotation";
import { confirmExcelInput } from "../src/quotations/excel-quotation.contracts";
import { ExcelQuotationFiles } from "../src/quotations/excel-quotation-files.service";
import { revisionInput } from "../src/quotations/quotations.contracts";
import { QuotationsService } from "../src/quotations/quotations.service";
import { parseWordQuotation } from "../src/quotations/word-quotation";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

const url = new URL(process.env.DATABASE_URL ?? "");
const dedicated =
	url.hostname === "127.0.0.1" &&
	/^\/quotation_isolated_test_[a-f0-9]{32}$/.test(url.pathname) &&
	url.pathname.slice(1) === process.env.OWNED_TEST_DATABASE;
if (!dedicated) requireOwnedMailDatabase();
const keep = dedicated && !!process.env.M4_QA_STATE;
for (const workspace of ["ingcho", "pangoo"].filter(
	(name) => !process.env.M4_WORKSPACE || name === process.env.M4_WORKSPACE,
)) {
	test(workspace +
		" imports its mail attachment, finds the original line and saves a guarded quotation reply", async () => {
		const word = workspace === "pangoo",
			actor = randomUUID(),
			mailboxOwner = randomUUID(),
			companyId = randomUUID(),
			recipient = "buyer@example.invalid",
			email = actor + "@example.invalid";
		const store = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		const root = keep
			? store!
			: await mkdtemp(join(tmpdir(), "quotation-mail-"));
		const prior = await db.accessPolicy.findUnique({
			where: { id: WORKSPACE_ID },
		});
		process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
		try {
			await db.organization.upsert({
				where: { id: WORKSPACE_ID },
				create: {
					id: WORKSPACE_ID,
					name: workspace,
					slug: workspace,
					createdAt: new Date(),
				},
				update: {},
			});
			await db.accessPolicy.upsert({
				where: { id: WORKSPACE_ID },
				create: { id: WORKSPACE_ID, enabled: true },
				update: { enabled: true },
			});
			await db.user.create({
				data: {
					id: actor,
					name: "M4 " + workspace,
					email,
					emailVerified: true,
				},
			});
			await db.member.create({
				data: {
					id: actor,
					userId: actor,
					role: "member",
					organizationId: WORKSPACE_ID,
					createdAt: new Date(),
				},
			});
			const grants = [
				...["read", "update"].map((action) => ({
					resource: "company",
					action,
					scope: "own",
				})),
				...["read", "update", "create", "send"].map((action) => ({
					resource: "mail",
					action,
					scope: "own",
				})),
			];
			await db.accessRole.create({ data: { id: actor, name: actor, grants } });
			await db.accessMember.create({
				data: { userId: actor, roleIds: [actor] },
			});
			const download = (on: boolean) =>
				db.accessRole.update({
					where: { id: actor },
					data: {
						grants: on
							? [
									...grants,
									{ resource: "mail", action: "download", scope: "own" },
								]
							: grants,
					},
				});
			await db.company.create({
				data: {
					id: companyId,
					name: workspace + " acceptance " + actor.slice(0, 5),
					poolState: "PRIVATE",
					ownerId: actor,
				},
			});
			const account = await db.mailboxAccount.create({
				data: {
					userId: actor,
					provider: "IMAP",
					email,
					smtpHost: "smtp.example.invalid",
					encryptedPassword: "unused-fixture",
				},
			});
			const thread = await db.emailThread.create({
				data: {
					rootMessageId: randomUUID(),
					companyId,
					subject: workspace + " sample quotation",
					firstMessageAt: new Date(),
					lastMessageAt: new Date(),
				},
			});
			const message = await db.emailMessage.create({
				data: {
					rfcMessageId: randomUUID() + "@example.invalid",
					threadId: thread.id,
					syncedByUserId: actor,
					fromEmail: recipient,
					recipients: [
						{ kind: "to", email },
						{ kind: "cc", email: "cc@example.invalid" },
					],
					sentAt: new Date(),
					direction: "INBOUND",
					subject: thread.subject,
					body: "Please update this quotation.",
					syncs: {
						create: {
							userId: actor,
							source: "imap",
							mailboxAccountId: account.id,
							inbox: true,
							direction: "INBOUND",
						},
					},
				},
			});
			const name = workspace + "-quotation." + (word ? "docx" : "xlsx");
			const bytes = await readFile(
				new URL(
					"../../../docs/plan/historical-quotation-samples/" + name,
					import.meta.url,
				),
			);
			const file = await db.emailAttachment.create({
				data: {
					messageId: message.id,
					filename: name,
					size: bytes.length,
					content: Uint8Array.from(bytes),
				},
			});
			const missing = await db.emailAttachment.create({
				data: {
					messageId: message.id,
					filename: "missing-" + name,
					size: bytes.length,
				},
			});
			const scoped = accessDatabase(db),
				access = new AccessService(db),
				files = new ExcelQuotationFiles(scoped),
				quotes = new QuotationsService(scoped);
			const run = async <T>(
				path: string,
				write: boolean,
				fn: () => Promise<T>,
			) => withAccess(await access.requestContext(actor, path, write), fn);
			const parse = (attachmentId = file.id, messageId = message.id) =>
				run("quotations.parseEmailAttachment", true, () =>
					files.stageMail(actor, companyId, { attachmentId, messageId }),
				);
			await expect(parse()).rejects.toThrow();
			await download(true);
			await expect(parse(missing.id)).rejects.toThrow("附件内容未保存");
			await db.emailAttachment.update({
				where: { id: missing.id },
				data: { content: new Uint8Array([1]) },
			});
			await expect(parse(missing.id)).rejects.toThrow("附件内容未保存");
			await db.user.create({
				data: {
					id: mailboxOwner,
					email: mailboxOwner + "@example.invalid",
					name: "Shared mailbox owner",
				},
			});
			await db.member.create({
				data: {
					id: mailboxOwner,
					organizationId: WORKSPACE_ID,
					userId: mailboxOwner,
					role: "member",
					createdAt: new Date(),
				},
			});
			const shared = await db.mailboxAccount.create({
				data: {
					userId: mailboxOwner,
					provider: "IMAP",
					email: mailboxOwner + "@example.invalid",
					grants: {
						create: { recipientId: actor, canRead: true, canDownload: false },
					},
				},
			});
			const sharedMessage = await db.emailMessage.create({
				data: {
					threadId: thread.id,
					rfcMessageId: randomUUID(),
					syncedByUserId: mailboxOwner,
					fromEmail: recipient,
					recipients: [],
					direction: "INBOUND",
					sentAt: new Date(),
					syncs: {
						create: {
							userId: mailboxOwner,
							source: "imap",
							mailboxAccountId: shared.id,
						},
					},
					attachments: {
						create: {
							filename: name,
							size: bytes.length,
							content: Uint8Array.from(bytes),
						},
					},
				},
				include: { attachments: true },
			});
			expect(
				await db.emailMessage.count({
					where: { id: sharedMessage.id, ...readableMailMessages(actor) },
				}),
			).toBe(1);
			await expect(
				parse(sharedMessage.attachments[0]!.id, sharedMessage.id),
			).rejects.toThrow("没有邮件附件下载权限");
			await expect(parse(file.id, randomUUID())).rejects.toThrow();
			const { draft, uploadToken } = await parse();
			expect(draft.items.length).toBe(word ? 3 : 7);
			const input = confirmExcelInput.parse({
				...draft,
				companyId,
				uploadToken,
				exchangeRate: null,
			});
			const confirm = () =>
				run("quotations.confirmImport", true, () =>
					files.confirm(actor, input),
				);
			await download(false);
			await expect(confirm()).rejects.toThrow();
			expect(await db.quotation.count({ where: { companyId } })).toBe(0);
			await download(true);
			const changed = Uint8Array.from(bytes);
			changed[0] = 0;
			await db.emailAttachment.update({
				where: { id: file.id },
				data: { content: changed },
			});
			await expect(confirm()).rejects.toThrow("邮件附件已变更");
			await db.emailAttachment.update({
				where: { id: file.id },
				data: { content: Uint8Array.from(bytes) },
			});
			const saved = await confirm();
			await expect(confirm()).rejects.toThrow("已导入");
			const original = await db.quotation.findUniqueOrThrow({
				where: { id: saved.id },
				include: {
					items: { orderBy: { sortOrder: "asc" } },
					sourceDocument: true,
				},
			});
			expect(original.total.toString()).toBe(word ? "181" : "850");
			expect(original.sourceEmailMessageId).toBe(message.id);
			expect(original.sourceDocument).toMatchObject({
				source: "MAIL",
				sourceAttachmentId: file.id,
				name,
			});
			expect(
				(
					await run("quotations.detail", false, () =>
						files.download(saved.id, "source"),
					)
				).bytes.equals(bytes),
			).toBe(true);
			const first = original.items[0]!;
			const lookup = await run("quotations.lookupItems", false, () =>
				quotes.lookupItems({
					companyId,
					q: first.sku ?? first.productName,
					limit: 30,
				}),
			);
			expect(lookup.find((i) => i.id === first.id)).toMatchObject({
				sourceLocation: first.sourceLocation,
				quotation: { id: saved.id },
			});
			const price = word ? "5.25" : "3.25";
			const revision = await run("quotations.createRevision", true, () =>
				quotes.createRevision(
					actor,
					revisionInput.parse({
						...original,
						parentQuotationId: saved.id,
						expectedRowVersion: original.rowVersion,
						items: original.items.map((i, n) => ({
							...i,
							quantity: i.quantity.toString(),
							unitPrice: n === 0 ? price : i.unitPrice.toString(),
						})),
					}),
				),
			);
			const library = new MailLibraryService(scoped),
				composer = new MailComposeService(
					scoped,
					new EmailDraftService(scoped, {} as never, {} as never),
					library,
					new MailSettingsService(scoped, library),
				);
			const reply = (
				mode: "REPLY" | "REPLY_ALL" = "REPLY",
				attachmentMode: "template" | "none" = "template",
			) =>
				run("google.startCompose", true, () =>
					composer.start(
						startComposeInput.parse({
							mode,
							messageId: message.id,
							quotationPrefill: {
								quotationId: revision.id,
								version: revision.version,
								includeBodyTable: true,
								attachmentMode,
							},
						}),
						actor,
					),
				);
			const { draft: created } = await reply();
			const stored = await db.emailDraft.findUniqueOrThrow({
				where: { id: created.id },
				include: { attachments: true },
			});
			expect(stored.threadId).toBe(thread.id);
			expect(stored.originMessageId).toBe(message.id);
			expect(stored.to).toMatchObject([{ email: recipient }]);
			expect(stored.attachments).toHaveLength(1);
			const attachment = stored.attachments[0]!;
			expect(attachment.filename.endsWith(word ? ".docx" : ".xlsx")).toBe(true);
			const filled = word
				? await parseWordQuotation(Buffer.from(attachment.content))
				: await parseExcelQuotation(
						attachment.filename,
						Buffer.from(attachment.content),
					);
			expect(filled.items[0]?.unitPrice).toBe(price);
			const content = JSON.stringify(stored.editorDocument);
			expect(content).toContain(first.productName);
			expect(content).toContain("Please update this quotation.");
			expect(content.indexOf('"table"')).toBeLessThan(
				content.indexOf('"blockquote"'),
			);
			expect(content).toContain(price);
			const all = await reply("REPLY_ALL", "none");
			expect(all.draft.cc).toMatchObject([{ email: "cc@example.invalid" }]);
			expect(all.draft.attachments).toHaveLength(0);
			const count = () => db.emailDraft.count({ where: { userId: actor } });
			const attachments = () =>
				db.emailDraftAttachment.count({ where: { draft: { userId: actor } } });
			const baseline = [await count(), await attachments()];
			const line = await db.quotationItem.findFirstOrThrow({
				where: { quotationId: revision.id },
				orderBy: { sortOrder: "asc" },
			});
			const prepare = ExcelQuotationFiles.prototype.prepareDownload;
			const race = spyOn(
				ExcelQuotationFiles.prototype,
				"prepareDownload",
			).mockImplementation(async function (
				this: ExcelQuotationFiles,
				...args: Parameters<typeof prepare>
			) {
				const result = await prepare.apply(this, args);
				return {
					...result,
					generate: async () => {
						const exported = await result.generate();
						await db.quotationItem.update({
							where: { id: line.id },
							data: { specification: "changed while generating" },
						});
						return exported;
					},
				};
			});
			try {
				await expect(reply()).rejects.toThrow("报价内容或收件人已变更");
			} finally {
				race.mockRestore();
				await db.quotationItem.update({
					where: { id: line.id },
					data: { specification: line.specification },
				});
			}
			expect([await count(), await attachments()]).toEqual(baseline);
			expect(
				await db.emailSendAttempt.count({ where: { userId: actor } }),
			).toBe(0);
			expect(
				await db.emailMessage.count({
					where: { threadId: thread.id, direction: "OUTBOUND" },
				}),
			).toBe(0);
			if (keep) {
				const session = await createDevSession(
					db,
					process.env.BETTER_AUTH_SECRET!,
					email,
				);
				await writeFile(
					process.env.M4_QA_STATE!,
					JSON.stringify({
						session,
						actor,
						companyId,
						threadId: thread.id,
						messageId: message.id,
						quoteId: saved.id,
						name,
						sku: first.sku,
						price,
						roleId: actor,
					}),
				);
			}
		} finally {
			if (!keep) {
				await db.emailThread.deleteMany({ where: { companyId } });
				await db.company.deleteMany({ where: { id: companyId } });
				await db.user.deleteMany({
					where: { id: { in: [actor, mailboxOwner] } },
				});
				await db.accessRole.deleteMany({ where: { id: actor } });
				if (prior)
					await db.accessPolicy.update({
						where: { id: WORKSPACE_ID },
						data: { enabled: prior.enabled },
					});
				else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
				if (store === undefined)
					delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
				else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = store;
				await rm(root, { recursive: true, force: true });
			}
		}
	}, 30000);
}
