import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import {
	mailDocumentAssetIds,
	plainMailDocument,
	readMailDocument,
} from "@crm/db/mail-content";
import { defaultMailPreferences } from "@crm/db/mail-preferences";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { EmailDraftService } from "../src/google/email-draft.service";
import { MailComposeService } from "../src/google/mail-compose.service";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(database.pathname)
)
	throw new Error("Dedicated mail-settings test database required.");
const run = `mail-settings-${randomUUID()}`;
const actor = `${run}-actor`;
const foreign = `${run}-foreign`;
const users = [actor, foreign];
const library = new MailLibraryService(db);
const settings = new MailSettingsService(db, library);
const drafts = new EmailDraftService(db, {} as never, {} as never);
const composer = new MailComposeService(db, drafts, library, settings);
const threads: string[] = [];
let createdWorkspace = false;
let primary = "";
let secondary = "";
let foreignAccount = "";
let readonly = "";
let template = { id: "", version: 0 };
let privateForeignTemplate = "";
let quick = { id: "", version: 0 };
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
	"base64",
);

async function currentVersion() {
	return (await settings.preferences({}, actor)).version;
}
async function original(
	accountId: string,
	options: { attachment?: boolean; subject?: string } = {},
) {
	const sentAt = new Date("2026-10-08T00:00:00Z");
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: `${run}-${randomUUID()}@example.test`,
			firstMessageAt: sentAt,
			lastMessageAt: sentAt,
			messageCount: 1,
		},
	});
	threads.push(thread.id);
	return db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: `${run}-${randomUUID()}@example.test`,
			syncedByUserId: actor,
			direction: "INBOUND",
			fromEmail: "buyer@example.test",
			fromName: "Buyer",
			recipients: [{ email: `${actor}@example.test`, kind: "to" }],
			subject: options.subject ?? "Re: Fwd: Quote",
			body: "Original text",
			sentAt,
			syncs: {
				create: {
					userId: actor,
					source: `MAILBOX:${accountId}`,
					mailboxAccountId: accountId,
				},
			},
			...(options.attachment
				? {
						attachments: {
							create: {
								filename: "quote.pdf",
								mimeType: "application/pdf",
								size: 3,
								content: Buffer.from("pdf"),
							},
						},
					}
				: {}),
		},
	});
}

beforeAll(async () => {
	const workspace = await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (!workspace) {
		createdWorkspace = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Mail settings fixture",
				slug: "mail-settings-fixture",
				createdAt: new Date(),
			},
		});
	}
	for (const id of users) {
		await db.user.create({
			data: {
				id,
				name: id === actor ? "Sender" : "Foreign sender",
				email: `${id}@example.test`,
			},
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "owner",
				createdAt: new Date(),
			},
		});
	}
	primary = (
		await db.mailboxAccount.create({
			data: {
				userId: actor,
				provider: "IMAP",
				email: `${actor}@example.test`,
				label: "Primary",
				smtpHost: "smtp.example.test",
				encryptedPassword: "fixture-no-network",
			},
		})
	).id;
	secondary = (
		await db.mailboxAccount.create({
			data: {
				userId: actor,
				provider: "IMAP",
				email: `${actor}-second@example.test`,
				label: "Secondary",
				smtpHost: "smtp.example.test",
				encryptedPassword: "fixture-no-network",
			},
		})
	).id;
	foreignAccount = (
		await db.mailboxAccount.create({
			data: {
				userId: foreign,
				provider: "IMAP",
				email: `${foreign}@example.test`,
				smtpHost: "smtp.example.test",
				encryptedPassword: "fixture-no-network",
			},
		})
	).id;
	readonly = (
		await db.mailboxAccount.create({
			data: {
				userId: actor,
				provider: "GMAIL",
				email: `${actor}-gmail@example.test`,
			},
		})
	).id;
	privateForeignTemplate = (
		await library.saveTemplate(
			{
				name: "Foreign private template",
				subject: "Private",
				document: plainMailDocument("Private body"),
			},
			foreign,
		)
	).id;
});
afterAll(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	if (
		createdWorkspace &&
		(await db.member.count({ where: { organizationId: WORKSPACE_ID } })) === 0
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	expect(
		await db.mailPreference.count({ where: { userId: { in: users } } }),
	).toBe(0);
	expect(
		await db.mailQuickText.count({ where: { userId: { in: users } } }),
	).toBe(0);
});

describe("persistent personal mail settings", () => {
	it("desktop feeds establish a baseline and include only actionable work and rejected sends", async () => {
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				settings: {
					desktopNewMailNotifications: true,
					newMailNotifications: false,
					desktopPendingMailNotifications: true,
					desktopSendFailureNotifications: true,
				},
			},
			actor,
		);
		const initial = await settings.desktopNotifications({}, actor);
		expect(initial.feeds.pendingMail?.items).toEqual([]);
		expect(initial.feeds.sendFailure?.items).toEqual([]);
		const now = new Date(Date.now() - 1000);
		const start = new Date(now.getTime() - 1000).toISOString();
		const message = await original(primary);
		await db.mailWork.create({
			data: {
				threadId: message.threadId,
				ownerId: actor,
				status: "NEEDS_REPLY",
				updatedAt: now,
			},
		});
		const rejected = `${run}-desktop-rejected`;
		const unknown = `${run}-desktop-unknown`;
		for (const [id, outcome] of [
			[rejected, "REJECTED"],
			[unknown, "UNKNOWN"],
		] as const)
			await db.emailSendAttempt.create({
				data: {
					id,
					userId: actor,
					messageId: `${id}@example.test`,
					outcome,
					snapshot: { senderOwnerId: actor, senderAccountId: primary },
					startedAt: now,
					finishedAt: now,
				},
			});
		const window = { startedAt: start, after: start };
		await db.emailMessage.update({
			where: { id: message.id },
			data: { sentAt: now, isRead: false },
		});
		await db.emailMessageSync.updateMany({
			where: { messageId: message.id, userId: actor },
			data: { source: `zoho:${primary}`, inbox: true, createdAt: now },
		});
		expect((await settings.notifications(window, actor)).items).toEqual([]);
		const arrived = await settings.desktopNotifications(
			{ newMail: window },
			actor,
		);
		expect(arrived.feeds.newMail?.items).toMatchObject([
			{
				id: message.id,
				threadId: message.threadId,
				fromEmail: "buyer@example.test",
				fromName: "Buyer",
				subject: "Re: Fwd: Quote",
			},
		]);
		expect(arrived.unread).toBe(1);
		const feed = await settings.desktopNotifications(
			{ pendingMail: window, sendFailure: window },
			actor,
		);
		expect(
			feed.feeds.pendingMail?.items.map((item) => item.id.split(":")[0]),
		).toEqual([message.threadId]);
		expect(
			feed.feeds.sendFailure?.items.map((item) => item.id.split(":")[0]),
		).toEqual([rejected]);
		await db.mailWork.update({
			where: { threadId: message.threadId },
			data: { status: "DONE" },
		});
		const finished = await settings.desktopNotifications(
			{ pendingMail: window },
			actor,
		);
		expect(finished.feeds.pendingMail?.items).toEqual([]);
		await db.mailWork.update({
			where: { threadId: message.threadId },
			data: {
				status: "WAITING",
				followUpAt: new Date(Date.now() + 60_000),
				updatedAt: now,
			},
		});
		expect(
			(await settings.desktopNotifications({ pendingMail: window }, actor))
				.feeds.pendingMail?.items,
		).toEqual([]);
		await db.mailWork.update({
			where: { threadId: message.threadId },
			data: { followUpAt: now, updatedAt: now },
		});
		expect(
			(await settings.desktopNotifications({ pendingMail: window }, actor))
				.feeds.pendingMail?.items,
		).toHaveLength(1);
		await db.mailWork.update({
			where: { threadId: message.threadId },
			data: { snoozedUntil: new Date(Date.now() + 60_000) },
		});
		expect(
			(await settings.desktopNotifications({ pendingMail: window }, actor))
				.feeds.pendingMail?.items,
		).toEqual([]);
		const pageIds = Array.from(
			{ length: 201 },
			(_, index) => `${run}-page-${index.toString().padStart(3, "0")}`,
		);
		await db.emailSendAttempt.createMany({
			data: pageIds.map((id) => ({
				id,
				userId: actor,
				messageId: `${id}@example.test`,
				outcome: "REJECTED" as const,
				snapshot: { senderOwnerId: actor, senderAccountId: primary },
				startedAt: now,
				finishedAt: now,
			})),
		});
		const first = (
			await settings.desktopNotifications({ sendFailure: window }, actor)
		).feeds.sendFailure;
		expect(first?.hasMore).toBe(true);
		expect(first?.items).toHaveLength(200);
		if (!first?.nextAfterId) throw new Error("Expected a continuation cursor.");
		const second = (
			await settings.desktopNotifications(
				{
					sendFailure: {
						startedAt: start,
						after: first.nextAfter,
						afterId: first.nextAfterId,
					},
				},
				actor,
			)
		).feeds.sendFailure;
		expect(second?.hasMore).toBe(false);
		if (!second) throw new Error("Expected the final page.");
		const allIds = [...first.items, ...second.items].map(
			(item) => item.id.split(":")[0],
		);
		expect(new Set(allIds).size).toBe(202);
		expect(pageIds.every((id) => allIds.includes(id))).toBe(true);
		const delegatedId = `${run}-delegated-failure`;
		await db.emailSendAttempt.create({
			data: {
				id: delegatedId,
				userId: actor,
				messageId: `${delegatedId}@example.test`,
				outcome: "REJECTED",
				snapshot: { senderOwnerId: foreign, senderAccountId: foreignAccount },
				startedAt: now,
				finishedAt: now,
			},
		});
		const delegateWindow = {
			startedAt: start,
			after: now.toISOString(),
			afterId: delegatedId.slice(0, -1),
		};
		const visibleFailure = async () => {
			const result = await settings.desktopNotifications(
				{ sendFailure: delegateWindow },
				actor,
			);
			return result.feeds.sendFailure?.items.some((item) =>
				item.id.startsWith(`${delegatedId}:`),
			);
		};
		expect(await visibleFailure()).toBe(false);
		const grant = await db.mailboxAccountGrant.create({
			data: {
				mailboxAccountId: foreignAccount,
				recipientId: actor,
				canRead: true,
			},
		});
		expect(await visibleFailure()).toBe(true);
		await db.mailboxAccountGrant.update({
			where: { id: grant.id },
			data: { canRead: false },
		});
		expect(await visibleFailure()).toBe(false);
		await db.mailboxAccountGrant.delete({ where: { id: grant.id } });
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				settings: {
					desktopPendingMailNotifications: false,
					desktopSendFailureNotifications: false,
				},
			},
			actor,
		);
		expect(
			(await settings.desktopNotifications({}, actor)).feeds.sendFailure,
		).toBeNull();
		await db.mailPreference.delete({ where: { userId: actor } });
	});
	it("serializes first-save CAS and keeps preferences private", async () => {
		expect((await settings.preferences({}, actor)).effective).toEqual(
			defaultMailPreferences(),
		);
		const writes = await Promise.allSettled([
			settings.savePreferences(
				{ expectedVersion: null, settings: { fontFamily: "Arial" } },
				actor,
			),
			settings.savePreferences(
				{ expectedVersion: null, settings: { fontSize: 18 } },
				actor,
			),
		]);
		expect(writes.filter((write) => write.status === "fulfilled")).toHaveLength(
			1,
		);
		expect(
			writes.some(
				(write) =>
					write.status === "rejected" &&
					write.reason instanceof ConflictException,
			),
		).toBe(true);
		expect((await settings.preferences({}, foreign)).version).toBeNull();
	});
	it("validates owned, sendable default accounts and readable templates", async () => {
		for (const id of [foreignAccount, readonly])
			await expect(
				settings.savePreferences(
					{
						expectedVersion: await currentVersion(),
						settings: { defaultSenderMailboxAccountId: id },
					},
					actor,
				),
			).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			settings.savePreferences(
				{
					expectedVersion: await currentVersion(),
					settings: { defaultTemplates: { new: privateForeignTemplate } },
				},
				actor,
			),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			settings.preferences({ mailboxAccountId: foreignAccount }, actor),
		).rejects.toBeInstanceOf(NotFoundException);
		const options = await settings.options(actor);
		expect(
			options.accounts.every((account) => account.id !== foreignAccount),
		).toBe(true);
		expect(
			options.accounts.find((account) => account.id === readonly)?.canSend,
		).toBe(false);
		expect(JSON.stringify(options)).not.toContain("fixture-no-network");
		expect(
			options.templates.every((row) => row.id !== privateForeignTemplate),
		).toBe(true);
	});
	it("inherits global values, preserves explicit template disable and resets account overrides", async () => {
		template = await library.saveTemplate(
			{
				name: "Default template",
				subject: "Quote",
				document: plainMailDocument("Hello from {{senderName}}"),
			},
			actor,
		);
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				settings: {
					fontFamily: "Calibri",
					fontSize: 16,
					defaultSenderMailboxAccountId: primary,
					defaultTemplates: {
						new: template.id,
						reply: template.id,
						forward: template.id,
					},
				},
			},
			actor,
		);
		const account = await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				mailboxAccountId: secondary,
				settings: { fontSize: 24, defaultTemplates: { reply: null } },
			},
			actor,
		);
		expect(account.effective.fontSize).toBe(24);
		expect(account.effective.fontFamily).toBe("Calibri");
		expect(account.effective.defaultTemplates).toEqual({
			new: template.id,
			reply: null,
			forward: template.id,
		});
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				settings: { fontFamily: "Arial" },
			},
			actor,
		);
		expect(
			(await settings.preferences({ mailboxAccountId: secondary }, actor))
				.effective,
		).toMatchObject({ fontFamily: "Arial", fontSize: 24 });
		await expect(
			settings.resetAccountPreferences(
				{ mailboxAccountId: secondary, expectedVersion: account.version },
				actor,
			),
		).rejects.toBeInstanceOf(ConflictException);
		const reset = await settings.resetAccountPreferences(
			{ mailboxAccountId: secondary, expectedVersion: await currentVersion() },
			actor,
		);
		expect(reset.hasOverride).toBe(false);
		expect(reset.effective.defaultTemplates.reply).toBe(template.id);
	});
	it("keeps quick texts private, account-scoped and versioned", async () => {
		quick = await settings.saveQuickText(
			{
				expectedVersion: null,
				mailboxAccountId: primary,
				name: "报价",
				content: "Quotation\n<literal>",
			},
			actor,
		);
		await settings.saveQuickText(
			{
				expectedVersion: null,
				mailboxAccountId: null,
				name: "全局",
				content: "Global greeting",
			},
			actor,
		);
		expect(await settings.quickTexts({}, foreign)).toHaveLength(0);
		await expect(
			settings.quickText({ id: quick.id }, foreign),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			settings.saveQuickText(
				{
					id: quick.id,
					expectedVersion: quick.version,
					mailboxAccountId: null,
					name: "stolen",
					content: "stolen",
				},
				foreign,
			),
		).rejects.toBeInstanceOf(NotFoundException);
		expect(
			(await settings.quickTexts({ mailboxAccountId: secondary }, actor)).some(
				(row) => row.id === quick.id,
			),
		).toBe(false);
		await expect(
			settings.quickText({ id: quick.id, mailboxAccountId: secondary }, actor),
		).rejects.toBeInstanceOf(NotFoundException);
		expect(
			(
				await settings.quickTexts(
					{ mailboxAccountId: primary, q: "报价" },
					actor,
				)
			).map((row) => row.id),
		).toEqual([quick.id]);
		const writes = await Promise.allSettled(
			["A", "B"].map((content) =>
				settings.saveQuickText(
					{
						id: quick.id,
						expectedVersion: quick.version,
						mailboxAccountId: primary,
						name: "报价",
						content,
					},
					actor,
				),
			),
		);
		expect(writes.filter((write) => write.status === "fulfilled")).toHaveLength(
			1,
		);
		await expect(
			settings.removeQuickText(
				{ id: quick.id, expectedVersion: quick.version },
				actor,
			),
		).rejects.toBeInstanceOf(ConflictException);
		const latest = await settings.quickText({ id: quick.id }, actor);
		await settings.removeQuickText(
			{ id: latest.id, expectedVersion: latest.version },
			actor,
		);
		await expect(
			settings.quickText({ id: latest.id }, actor),
		).rejects.toBeInstanceOf(NotFoundException);
	});
	it("applies a new-message default sender, template, safe image copy and account font", async () => {
		const image = await library.uploadAsset(
			{
				filename: "logo.png",
				mimeType: "image/png",
				contentBase64: png.toString("base64"),
			},
			actor,
		);
		const document = plainMailDocument("Hello {{senderName}}");
		document.content[0]?.content?.push({
			type: "image",
			attrs: { assetId: image.id, alt: "Logo" },
		});
		template = await library.saveTemplate(
			{
				id: template.id,
				expectedVersion: template.version,
				name: "Default template",
				subject: "Default subject",
				document,
			},
			actor,
		);
		await library.saveSignature(
			{ document: plainMailDocument("Signature {{senderName}}") },
			actor,
		);
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				mailboxAccountId: primary,
				settings: { fontFamily: "Verdana", fontSize: 20, fontColor: "#006B4F" },
			},
			actor,
		);
		const started = await composer.start(
			{ mode: "NEW", omitAttachmentIds: [] },
			actor,
		);
		expect(started.draft.senderAccountId).toBe(primary);
		expect(started.draft.subject).toBe("Default subject");
		expect(started.draft.body).toContain("Hello Sender");
		expect(started.draft.bodyHtml).toContain(
			"font-family:Verdana;font-size:20px;color:#006B4F",
		);
		expect(
			readMailDocument(started.draft.editorDocument).content.at(-1)?.type,
		).toBe("signature");
		expect(
			mailDocumentAssetIds(readMailDocument(started.draft.editorDocument)),
		).not.toContain(image.id);
		expect(started.draft.attachments).toHaveLength(1);
		expect((await library.template(template.id, actor)).document).toEqual(
			document,
		);
	});
	it("prefers the original reply account, merges subject prefixes and preserves original content", async () => {
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				mailboxAccountId: secondary,
				settings: {
					defaultTemplates: { reply: null },
					mergeSubjectPrefixes: true,
				},
			},
			actor,
		);
		const message = await original(secondary);
		const started = await composer.start(
			{ mode: "REPLY", messageId: message.id, omitAttachmentIds: [] },
			actor,
		);
		expect(started.draft.senderAccountId).toBe(secondary);
		expect(started.draft.subject).toBe("Re: Quote");
		expect(started.draft.body).toContain("Original text");
		expect(started.draft.to[0]?.email).toBe("buyer@example.test");
		expect(
			(await db.emailMessage.findUniqueOrThrow({ where: { id: message.id } }))
				.body,
		).toBe("Original text");
		const readOnlyMessage = await original(readonly);
		await expect(
			composer.start(
				{ mode: "REPLY", messageId: readOnlyMessage.id, omitAttachmentIds: [] },
				actor,
			),
		).rejects.toBeInstanceOf(BadRequestException);
	});
	it("rejects template changes while a delayed or scheduled draft is frozen", async () => {
		const started = await composer.start(
			{ mode: "NEW", omitAttachmentIds: [] },
			actor,
		);
		const original = await db.emailDraft.findUniqueOrThrow({
			where: { id: started.draft.id },
		});
		const job = await db.mailSendJob.create({
			data: {
				userId: actor,
				draftId: started.draft.id,
				scheduledAt: new Date(Date.now() + 3600000),
				contentVersion: started.draft.contentVersion,
				attachmentIds: [],
				expectedSender: `${actor}@example.test`,
				permissions: {},
			},
		});
		const input = {
			draftId: started.draft.id,
			expectedContentVersion: started.draft.contentVersion,
			templateId: template.id,
			templateVersion: template.version,
			mode: "replace" as const,
			values: {},
		};
		await expect(composer.apply(input, actor)).rejects.toBeInstanceOf(
			ConflictException,
		);
		await db.mailSendJob.update({
			where: { id: job.id },
			data: { status: "RUNNING" },
		});
		await expect(composer.apply(input, actor)).rejects.toBeInstanceOf(
			ConflictException,
		);
		expect(
			await db.emailDraft.findUniqueOrThrow({
				where: { id: started.draft.id },
			}),
		).toEqual(original);
	});
	it("keeps legacy mailbox replies scoped and excludes verified sending aliases from reply-all", async () => {
		const legacy = await db.mailboxAccount.create({
			data: {
				userId: actor,
				provider: "ZOHO",
				email: `${actor}-legacy@example.test`,
				legacyDefault: true,
				smtpHost: "smtp.example.test",
				encryptedPassword: "fixture-no-network",
			},
		});
		const message = await original(legacy.id);
		await db.emailMessageSync.updateMany({
			where: { messageId: message.id },
			data: {
				source: "zoho",
				mailboxAccountId: null,
				mailboxAddress: legacy.email,
			},
		});
		const reply = await composer.start(
			{
				mode: "REPLY",
				messageId: message.id,
				mailboxAccountId: legacy.id,
				omitAttachmentIds: [],
			},
			actor,
		);
		expect(reply.draft.senderAccountId).toBe(legacy.id);
		const automatic = await composer.start(
			{ mode: "REPLY", messageId: message.id, omitAttachmentIds: [] },
			actor,
		);
		expect(automatic.draft.senderAccountId).toBe(legacy.id);
		await db.mailboxAccount.update({
			where: { id: legacy.id },
			data: { enabled: false },
		});
		await expect(
			composer.start(
				{ mode: "REPLY", messageId: message.id, omitAttachmentIds: [] },
				actor,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		await db.mailboxAccount.update({
			where: { id: legacy.id },
			data: { enabled: true },
		});
		await db.mailboxAccount.update({
			where: { id: readonly },
			data: { legacyDefault: true },
		});
		const oldGmail = await original(readonly);
		await db.emailMessageSync.updateMany({
			where: { messageId: oldGmail.id },
			data: {
				mailboxAccountId: null,
				mailboxAddress: `${actor}-gmail@example.test`,
				source: "gmail",
			},
		});
		await expect(
			composer.start(
				{ mode: "REPLY", messageId: oldGmail.id, omitAttachmentIds: [] },
				actor,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			composer.start(
				{
					mode: "REPLY",
					messageId: message.id,
					mailboxAccountId: secondary,
					omitAttachmentIds: [],
				},
				actor,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		const verified = `${actor}-alias@example.test`;
		const unverified = `${actor}-pending@example.test`;
		await db.mailboxAlias.createMany({
			data: [
				{
					mailboxAccountId: secondary,
					email: verified,
					verifiedAt: new Date(),
				},
				{ mailboxAccountId: secondary, email: unverified },
			],
		});
		const aliased = await original(secondary);
		const originalRfc = `import-original-${run}@example.test`;
		await db.emailMessage.update({
			where: { id: aliased.id },
			data: {
				originalRfcMessageId: `<${originalRfc}>`,
				recipients: [
					{ email: verified, kind: "cc" },
					{ email: unverified, kind: "cc" },
					{ email: "colleague@example.test", kind: "cc" },
				],
			},
		});
		const all = await composer.start(
			{ mode: "REPLY_ALL", messageId: aliased.id, omitAttachmentIds: [] },
			actor,
		);
		expect(all.draft.cc.map((address) => address.email)).toEqual([
			unverified,
			"colleague@example.test",
		]);
		expect(all.draft.inReplyTo).toBe(`<${originalRfc}>`);
		expect(all.draft.references).toBe(`<${originalRfc}>`);
	});
	it("permits authorized text replies without copying protected inline images and keeps forwarding restricted", async () => {
		const message = await original(secondary);
		const before = await db.emailMessage.update({
			where: { id: message.id },
			data: {
				bodyHtml: '<p>Original text <img src="cid:protected@example.test"></p>',
			},
		});
		const attachment = await db.emailAttachment.create({
			data: {
				messageId: message.id,
				filename: "protected.png",
				mimeType: "image/png",
				contentId: "protected@example.test",
				content: png,
				size: png.byteLength,
			},
		});
		const grant = await db.mailboxAccountGrant.create({
			data: {
				mailboxAccountId: secondary,
				recipientId: foreign,
				canRead: true,
				canSend: true,
				canDownload: false,
			},
		});
		const reply = await composer.start(
			{
				mode: "REPLY",
				messageId: message.id,
				mailboxAccountId: secondary,
				omitAttachmentIds: [],
			},
			foreign,
		);
		expect(reply.draft.senderAccountId).toBe(secondary);
		expect(reply.draft.attachments).toHaveLength(0);
		expect(reply.draft.body).toContain("Original text");
		expect(reply.draft.body).toContain(
			"Inline image omitted because attachment download is not authorized",
		);
		expect(
			reply.notices.some((notice) =>
				notice.includes("attachment download is not authorized"),
			),
		).toBe(true);
		await expect(
			composer.start(
				{
					mode: "FORWARD",
					messageId: message.id,
					mailboxAccountId: secondary,
					omitAttachmentIds: [],
				},
				foreign,
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		const forward = await composer.start(
			{
				mode: "FORWARD",
				messageId: message.id,
				mailboxAccountId: secondary,
				omitAttachmentIds: [attachment.id],
			},
			foreign,
		);
		expect(forward.draft.attachments).toHaveLength(0);
		await db.mailboxAccountGrant.update({
			where: { id: grant.id },
			data: { canSend: false },
		});
		await expect(
			composer.start(
				{
					mode: "REPLY",
					messageId: message.id,
					mailboxAccountId: secondary,
					omitAttachmentIds: [],
				},
				foreign,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		await db.mailboxAccountGrant.update({
			where: { id: grant.id },
			data: { canRead: false, canSend: true },
		});
		await expect(
			composer.start(
				{
					mode: "REPLY",
					messageId: message.id,
					mailboxAccountId: secondary,
					omitAttachmentIds: [],
				},
				foreign,
			),
		).rejects.toBeInstanceOf(NotFoundException);
		expect(
			await db.emailMessage.findUniqueOrThrow({ where: { id: message.id } }),
		).toEqual(before);
	});
	it("initializes persisted recipient and tracking defaults without rewriting existing drafts", async () => {
		await settings.resetAccountPreferences(
			{ mailboxAccountId: primary, expectedVersion: await currentVersion() },
			actor,
		);
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				settings: {
					defaultCc: [
						" Copy@Example.test ",
						"copy@example.test",
						`${actor}@example.test`,
					],
					defaultBcc: ["copy@example.test", "blind@example.test"],
					defaultTracking: true,
				},
			},
			actor,
		);
		const started = await composer.start(
			{ mode: "NEW", omitAttachmentIds: [] },
			actor,
		);
		expect(started.draft.to).toEqual([]);
		expect(started.draft.cc.map((address) => address.email)).toEqual([
			"copy@example.test",
			`${actor}@example.test`,
		]);
		expect(started.draft.bcc.map((address) => address.email)).toEqual([
			"blind@example.test",
		]);
		expect(started.draft.trackingRequested).toBe(true);
		const before = await drafts.get(started.draft.id, actor);
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				mailboxAccountId: primary,
				settings: { defaultCc: [], defaultBcc: [], defaultTracking: false },
			},
			actor,
		);
		const next = await composer.start(
			{ mode: "NEW", omitAttachmentIds: [] },
			actor,
		);
		expect(next.draft.cc).toEqual([]);
		expect(next.draft.bcc).toEqual([]);
		expect(next.draft.trackingRequested).toBe(false);
		expect(await drafts.get(started.draft.id, actor)).toEqual(before);
	});
	it("keeps reply recipients ahead of defaults and deduplicates all recipient groups", async () => {
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				mailboxAccountId: secondary,
				settings: {
					defaultCc: [
						"buyer@example.test",
						"existing@example.test",
						"copy@example.test",
						`${actor}@example.test`,
					],
					defaultBcc: [
						"BUYER@example.test",
						"copy@example.test",
						"blind@example.test",
					],
					defaultTracking: true,
				},
			},
			actor,
		);
		const message = await original(secondary);
		await db.emailMessage.update({
			where: { id: message.id },
			data: {
				recipients: [
					{ email: `${actor}@example.test`, kind: "to" },
					{ email: "existing@example.test", name: "Existing", kind: "cc" },
				],
			},
		});
		const before = await db.emailMessage.findUniqueOrThrow({
			where: { id: message.id },
		});
		const reply = await composer.start(
			{ mode: "REPLY_ALL", messageId: message.id, omitAttachmentIds: [] },
			actor,
		);
		expect(reply.draft.to.map((address) => address.email)).toEqual([
			"buyer@example.test",
		]);
		expect(reply.draft.cc.map((address) => address.email)).toEqual([
			"existing@example.test",
			"copy@example.test",
			`${actor}@example.test`,
		]);
		expect(reply.draft.cc[0]?.name).toBe("Existing");
		expect(reply.draft.bcc.map((address) => address.email)).toEqual([
			"blind@example.test",
		]);
		expect(reply.draft.trackingRequested).toBe(true);
		const forward = await composer.start(
			{ mode: "FORWARD", messageId: message.id, omitAttachmentIds: [] },
			actor,
		);
		expect(forward.draft.to).toEqual([]);
		expect(forward.draft.cc.map((address) => address.email)).toEqual([
			"buyer@example.test",
			"existing@example.test",
			"copy@example.test",
			`${actor}@example.test`,
		]);
		expect(forward.draft.bcc.map((address) => address.email)).toEqual([
			"blind@example.test",
		]);
		expect(
			await db.emailMessage.findUniqueOrThrow({ where: { id: message.id } }),
		).toEqual(before);
	});
	it("uses the delegate's personal defaults without reading the mailbox owner's preferences", async () => {
		const version = (await settings.preferences({}, foreign)).version;
		await settings.savePreferences(
			{
				expectedVersion: version,
				settings: {
					defaultCc: ["delegate-copy@example.test"],
					defaultBcc: ["delegate-blind@example.test"],
					defaultTracking: true,
				},
			},
			foreign,
		);
		await db.mailboxAccountGrant.create({
			data: {
				mailboxAccountId: primary,
				recipientId: foreign,
				canRead: true,
				canSend: true,
				canDownload: false,
			},
		});
		const message = await original(primary);
		const reply = await composer.start(
			{
				mode: "REPLY",
				mailboxAccountId: primary,
				messageId: message.id,
				omitAttachmentIds: [],
			},
			foreign,
		);
		expect(reply.draft.senderAccountId).toBe(primary);
		expect(reply.draft.cc.map((address) => address.email)).toEqual([
			"delegate-copy@example.test",
		]);
		expect(reply.draft.bcc.map((address) => address.email)).toEqual([
			"delegate-blind@example.test",
		]);
		expect(reply.draft.trackingRequested).toBe(true);
		await expect(
			settings.preferences({ mailboxAccountId: primary }, foreign),
		).rejects.toBeInstanceOf(NotFoundException);
	});
	it("keeps read receipt defaults independent and preserves saved requests across legacy edits", async () => {
		await settings.savePreferences(
			{
				expectedVersion: await currentVersion(),
				settings: { defaultReadReceipt: true, defaultTracking: false },
			},
			actor,
		);
		await settings.savePreferences(
			{
				mailboxAccountId: secondary,
				expectedVersion: await currentVersion(),
				settings: { defaultReadReceipt: false },
			},
			actor,
		);
		expect(
			(await settings.preferences({ mailboxAccountId: secondary }, actor))
				.effective.defaultReadReceipt,
		).toBe(false);
		await settings.savePreferences(
			{
				mailboxAccountId: secondary,
				expectedVersion: await currentVersion(),
				settings: {},
				inherit: ["defaultReadReceipt", "defaultTracking"],
			},
			actor,
		);
		const started = await composer.start(
			{
				mode: "NEW",
				mailboxAccountId: secondary,
				omitAttachmentIds: [],
				initialMessage: {
					to: [{ email: "buyer@example.test" }],
					subject: "Receipt request",
					body: "Test",
				},
			},
			actor,
		);
		expect(started.draft.readReceiptRequested).toBe(true);
		expect(started.draft.trackingRequested).toBe(false);
		const legacy = await drafts.save(
			{
				draftId: started.draft.id,
				expectedContentVersion: started.draft.contentVersion,
				to: started.draft.to,
				cc: [],
				bcc: [],
				subject: started.draft.subject,
				body: started.draft.body,
				editorDocument: started.draft.editorDocument,
			},
			actor,
		);
		expect(legacy.readReceiptRequested).toBe(true);
		const changed = await drafts.save(
			{
				draftId: legacy.id,
				expectedContentVersion: legacy.contentVersion,
				to: legacy.to,
				cc: [],
				bcc: [],
				subject: legacy.subject,
				body: legacy.body,
				editorDocument: legacy.editorDocument,
				readReceiptRequested: false,
			},
			actor,
		);
		expect(changed.readReceiptRequested).toBe(false);
		expect(changed.contentVersion).not.toBe(legacy.contentVersion);
		expect((await drafts.get(changed.id, actor)).readReceiptRequested).toBe(
			false,
		);
	});
	it("clears deleted default template and disconnected sender selections without exposing stale references", async () => {
		await db.mailboxAccount.update({
			where: { id: primary },
			data: { enabled: false },
		});
		await db.mailTemplate.delete({ where: { id: template.id } });
		const values = await settings.preferences({}, actor);
		expect(values.effective.defaultSenderMailboxAccountId).toBeNull();
		expect(values.effective.defaultTemplates.new).toBeNull();
	});
	it("round-trips every personal setting through a new service and rejects stale full-form saves", async () => {
		const preferences = {
			...defaultMailPreferences(),
			readingMode: "list" as const,
			fontFamily: "Verdana" as const,
			fontSize: 24 as const,
			fontColor: "#006B4F" as const,
			mergeSubjectPrefixes: false,
			attachmentReminder: false,
			spellCheck: false,
			composeInNewWindow: true,
			showAiEntry: false,
			bulkView: "messages" as const,
			bulkMailPlacement: "separate" as const,
			afterDelete: "list" as const,
			afterMove: "list" as const,
			afterReport: "list" as const,
			pageSize: 25 as const,
			sendDelaySeconds: 120 as const,
			bulkIntervalSeconds: 1800,
			newMailNotifications: false,
			customerPoolEmailNotifications: false,
			desktopNewMailNotifications: true,
			desktopPendingMailNotifications: true,
			desktopSendFailureNotifications: true,
			defaultSenderMailboxAccountId: secondary,
			defaultCc: ["roundtrip-cc@example.test"],
			defaultBcc: ["roundtrip-bcc@example.test"],
			defaultTracking: true,
			defaultReadReceipt: true,
			pasteFormat: "ask" as const,
		};
		const expectedVersion = await currentVersion();
		await settings.savePreferences(
			{ expectedVersion, settings: preferences },
			actor,
		);
		const reopened = new MailSettingsService(db, new MailLibraryService(db));
		const persisted = await reopened.preferences({}, actor);
		for (const key of Object.keys(preferences) as (keyof typeof preferences)[])
			expect(persisted.effective[key]).toEqual(preferences[key]);
		await expect(
			reopened.savePreferences(
				{ expectedVersion, settings: { ...preferences, fontSize: 10 } },
				actor,
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await reopened.preferences({}, actor)).toEqual(persisted);
	});
});
