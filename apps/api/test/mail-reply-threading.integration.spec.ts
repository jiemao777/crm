import { beforeAll, describe, expect, it } from "bun:test";
import { randomBytes } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConfigService } from "@nestjs/config";
import { simpleParser } from "mailparser";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import {
	contentVersion,
	DRAFT_SELECT,
	EmailDraftService,
} from "../src/google/email-draft.service";
import { saveDraftInput } from "../src/google/google.contracts";
import {
	MailComposeService,
	startComposeInput,
} from "../src/google/mail-compose.service";
import { messageReplyReferences, normaliseMessageId } from "../src/google/mime";
import type { ProviderDraftMailbox } from "../src/google/provider-draft-imap";
import { ProviderDraftSyncService } from "../src/google/provider-draft-sync.service";
import {
	MailIngestionService,
	type NormalizedMailMessage,
} from "../src/mail/mail-ingestion.service";
import { bindWebsiteInquiryReply } from "../src/mail/website-inquiry-delivery";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";
import { compileMail } from "../src/zoho/mail-mime";
import { ZohoCredentialsService } from "../src/zoho/zoho-credentials.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

const guarded = accessDatabase(db);
const agent = {
	mailReceived: async () => undefined,
	inquiryChanged: async () => undefined,
} as never;
const stamp = new ActivityStampService(guarded);
const ingestion = new MailIngestionService(guarded, stamp, agent);
const conversations = new ConversationService(guarded, {} as never, stamp);
const library = new MailLibraryService(guarded);
const drafts = new EmailDraftService(guarded, {} as never, conversations);
const composer = new MailComposeService(
	guarded,
	drafts,
	library,
	new MailSettingsService(guarded, library),
);
const credentials = new ZohoCredentialsService(
	new ConfigService({
		CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
	}),
);
const accounts = {
	a: { id: "thread-a", userId: "thread-owner", email: "a@sales.test" },
	b: { id: "thread-b", userId: "thread-owner", email: "b@sales.test" },
	other: { id: "thread-x", userId: "thread-other", email: "x@sales.test" },
};
type Mailbox = keyof typeof accounts;
let uid = 0;

async function receive(
	mailbox: Mailbox,
	id: string,
	headers: {
		inReplyTo?: string;
		references?: string;
		sentAt?: Date;
		outbound?: boolean;
	} = {},
) {
	const account = accounts[mailbox];
	const session = await ingestion.forMailbox({
		source: "zoho",
		userId: account.userId,
		mailboxAccountId: account.id,
		mailboxAddress: account.email,
		autoCreate: false,
		skipAutomation: true,
		skipRules: true,
	});
	uid += 1;
	const replyReferences = messageReplyReferences(
		headers.references,
		headers.inReplyTo,
	);
	const message: NormalizedMailMessage = {
		rfcMessageId: normaliseMessageId(id),
		originalRfcMessageId: id,
		inReplyTo: headers.inReplyTo ? normaliseMessageId(headers.inReplyTo) : null,
		rootMessageId: normaliseMessageId(replyReferences ?? id),
		replyReferences,
		subject: "Sample order",
		from: {
			email: headers.outbound ? account.email : "buyer@customer.test",
			name: null,
		},
		recipients: [{ email: account.email, name: null, kind: "to" }],
		body: "Hello",
		bodyHtml: null,
		sentAt: headers.sentAt ?? new Date(Date.UTC(2026, 11, 1, 0, uid)),
		direction: headers.outbound ? "OUTBOUND" : "INBOUND",
		providerMessageId: String(uid),
		folderId: null,
		isRead: false,
		starred: false,
		attachments: [],
	};
	return session.ingest(message);
}

async function reply(messageId: string, mailbox: Mailbox) {
	const result = await composer.start(
		startComposeInput.parse({
			mode: "REPLY",
			messageId,
			mailboxAccountId: accounts[mailbox].id,
		}),
		accounts[mailbox].userId,
	);
	return db.emailDraft.findUniqueOrThrow({
		where: { id: result.draft.id },
		select: DRAFT_SELECT,
	});
}

beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Threading fixture",
			slug: "threading-fixture",
			createdAt: new Date(),
		},
	});
	for (const userId of ["thread-owner", "thread-other"]) {
		await db.user.create({
			data: { id: userId, name: userId, email: `${userId}@sales.test` },
		});
		await db.member.create({
			data: {
				id: `${userId}-member`,
				userId,
				organizationId: WORKSPACE_ID,
				role: "owner",
				createdAt: new Date(),
			},
		});
	}
	await db.mailboxAccount.createMany({
		data: Object.values(accounts).map((account) => ({
			...account,
			provider: "ZOHO",
			imapHost: "imap.example.test",
			smtpHost: "smtp.example.test",
			encryptedPassword: credentials.encrypt("fixture"),
		})),
	});
});

describe("reply threading", () => {
	it("keeps one conversation from receipt through draft, MIME and the next reply", async () => {
		const received = await receive("a", "<CAFirstMixed@mail.test>", {
			inReplyTo: "<Mid-1@sales.test>",
			references: "<Root-1@sales.test> <Mid-1@sales.test>",
		});
		const draft = await reply(received.messageId, "a");
		const references =
			"<Root-1@sales.test> <Mid-1@sales.test> <CAFirstMixed@mail.test>";
		expect(draft.inReplyTo).toBe("<CAFirstMixed@mail.test>");
		expect(draft.references).toBe(references);

		await drafts.save(
			saveDraftInput.parse({
				draftId: draft.id,
				expectedContentVersion: contentVersion(draft),
				to: [{ email: "buyer@customer.test" }],
				subject: "Re: Sample order",
				body: "Invoice attached",
				editorDocument: draft.editorDocument,
			}),
			"thread-owner",
		);
		const saved = await db.emailDraft.findUniqueOrThrow({
			where: { id: draft.id },
		});
		expect(saved).toMatchObject({
			threadId: received.threadId,
			inReplyTo: draft.inReplyTo,
			references,
		});

		const { raw } = await compileMail({
			from: accounts.a.email,
			to: "buyer@customer.test",
			subject: saved.subject,
			text: "Invoice attached",
			messageId: "<crm-1@crm.local>",
			inReplyTo: saved.inReplyTo ?? undefined,
			references: saved.references ?? undefined,
		});
		const mime = await simpleParser(raw);
		expect(mime.inReplyTo).toBe("<CAFirstMixed@mail.test>");
		expect(mime.references).toEqual(references.split(" "));

		const sentAt = new Date("2026-12-02T00:00:00.123Z");
		const sent = await conversations.recordOutbound(
			{
				messageId: "crm-1@crm.local",
				mailboxAccountId: accounts.a.id,
				fromEmail: accounts.a.email,
				to: [{ email: "buyer@customer.test" }],
				cc: [],
				bcc: [],
				subject: saved.subject,
				body: "Invoice attached",
				sentAt,
				threadId: saved.threadId,
				inReplyTo: saved.inReplyTo,
				references: saved.references,
			},
			"thread-owner",
		);
		expect(sent.threadId).toBe(received.threadId);
		const echo = await receive("a", "<crm-1@crm.local>", {
			inReplyTo: "<CAFirstMixed@mail.test>",
			sentAt: new Date("2026-12-02T00:00:00.000Z"),
			outbound: true,
		});
		expect(echo.status).toBe("existing");
		const next = await receive("a", "<CASecondMixed@mail.test>", {
			inReplyTo: "<crm-1@crm.local>",
			references: "<cafirstmixed@mail.test> <crm-1@crm.local>",
		});
		expect(next.threadId).toBe(received.threadId);
	});

	it("never joins a parent that only another mailbox holds", async () => {
		const foreign = await receive("other", "<Secret@mail.test>", {
			references: "<Secret-root@mail.test>",
		});
		const mine = await receive("a", "<Mine@mail.test>", {
			inReplyTo: "<Secret@mail.test>",
		});
		expect(mine.threadId).not.toBe(foreign.threadId);
		const unread = await receive("b", "<In-b@mail.test>");
		const inA = await receive("a", "<In-a@mail.test>", {
			inReplyTo: "<In-b@mail.test>",
			references: "<Elsewhere@mail.test> <In-b@mail.test>",
		});
		expect(inA.threadId).not.toBe(unread.threadId);
	});

	it("prefers the direct parent over a later ancestor fragment", async () => {
		const parent = await receive("a", "<Direct@mail.test>");
		const ancestor = await receive("a", "<Ancestor@mail.test>");
		const child = await receive("a", "<Child@mail.test>", {
			inReplyTo: "<Direct@mail.test>",
			references: "<Ancestor@mail.test> <Direct@mail.test>",
		});
		expect(parent.threadId).not.toBe(ancestor.threadId);
		expect(child.threadId).toBe(parent.threadId);
	});

	it("files a late parent with the reply that arrived first", async () => {
		const child = await receive("a", "<Late-child@mail.test>", {
			inReplyTo: "<Late-parent@mail.test>",
			references: "<Cut@mail.test> <Late-parent@mail.test>",
		});
		const parent = await receive("a", "<Late-parent@mail.test>", {
			references: "<True-root@mail.test>",
		});
		expect(parent.threadId).toBe(child.threadId);
	});

	it("opens a reply whose root is stored only in the owner's other mailbox", async () => {
		const root = await receive("a", "<Cross-root@mail.test>");
		const parent = await receive("b", "<Cross-parent@mail.test>", {
			inReplyTo: "<Cross-root@mail.test>",
		});
		expect(parent.threadId).toBe(root.threadId);
		const draft = await reply(parent.messageId, "b");
		expect(draft.references).toBe(
			"<Cross-root@mail.test> <Cross-parent@mail.test>",
		);
		await expect(
			drafts.save(
				saveDraftInput.parse({
					draftId: draft.id,
					expectedContentVersion: contentVersion(draft),
					references: "<Secret@mail.test> <Cross-parent@mail.test>",
					editorDocument: draft.editorDocument,
				}),
				"thread-owner",
			),
		).rejects.toThrow("The referenced mail is not in your mailbox.");
		expect(
			await db.emailDraft.findUniqueOrThrow({
				where: { id: draft.id },
				select: { references: true },
			}),
		).toEqual({ references: draft.references });
	});

	it("applies the inquiry check to a reused mixed-case Message-ID", async () => {
		const inquiry = await receive("a", "<Form-Mixed@site.test>");
		await db.emailMessage.update({
			where: { id: inquiry.messageId },
			data: { rfcMessageId: "zoho-fixture@crm.invalid" },
		});
		await db.websiteInquiry.create({
			data: {
				messageId: inquiry.messageId,
				sourceOwnerId: "thread-owner",
				sourceAccountId: accounts.a.id,
				receivedAt: new Date(),
				template: "contact",
				request: "Sample request",
				ownerId: "thread-other",
				status: "ASSIGNED",
				customerEmail: "buyer@customer.test",
			},
		});
		await expect(
			db.$transaction((tx) =>
				bindWebsiteInquiryReply(
					tx,
					{
						composeMode: "REPLY",
						originMessageId: null,
						threadId: null,
						inReplyTo: "<form-mixed@site.test>",
						references: null,
						to: [{ email: "buyer@customer.test", name: null }],
						cc: [],
						bcc: [],
					} as never,
					"thread-owner",
				),
			),
		).rejects.toThrow("询盘归属已变更");
	});

	it("keeps the reply identity of a draft written in another client", async () => {
		const parent = await receive("a", "<External-parent@mail.test>", {
			references: "<External-root@mail.test>",
		});
		const raws = new Map<number, Buffer>();
		for (const [index, inReplyTo] of [
			"<External-parent@mail.test>",
			"<Not-synced@mail.test>",
		].entries())
			raws.set(
				index + 1,
				(
					await compileMail({
						from: accounts.a.email,
						to: "buyer@customer.test",
						subject: `External ${index + 1}`,
						text: "Draft",
						messageId: `<external-${index + 1}@zoho.test>`,
						inReplyTo,
						references: inReplyTo,
					})
				).raw,
			);
		const mailbox = {
			path: "Drafts",
			uidValidity: "1",
			entries: async () =>
				new Map(
					[...raws].map(([id, raw]) => [
						`mid:external-${id}@zoho.test`,
						{
							key: `mid:external-${id}@zoho.test`,
							messageId: `external-${id}@zoho.test`,
							uid: id,
							size: raw.length,
							revision: null,
						},
					]),
				),
			read: async (entry: { uid: number }) => raws.get(entry.uid) ?? null,
		} as unknown as ProviderDraftMailbox;
		class Sync extends ProviderDraftSyncService {
			protected override readonly openMailbox: ProviderDraftSyncService["openMailbox"] =
				async (_account, _password, _readOnly, operation) => operation(mailbox);
		}
		const result = await new Sync(db, credentials).pull(
			"thread-owner",
			accounts.a.id,
		);
		expect(result.imported).toBe(2);
		const linked = await db.emailDraft.findFirstOrThrow({
			where: { subject: "External 1" },
		});
		expect(linked).toMatchObject({
			threadId: parent.threadId,
			composeMode: "REPLY",
			inReplyTo: "<External-parent@mail.test>",
			references: "<External-root@mail.test> <External-parent@mail.test>",
		});
		await drafts.get(linked.id, "thread-owner");
		const unlinked = await db.emailDraft.findFirstOrThrow({
			where: { subject: "External 2" },
		});
		expect(unlinked.inReplyTo).toBeNull();
		await drafts.get(unlinked.id, "thread-owner");
	});
});
