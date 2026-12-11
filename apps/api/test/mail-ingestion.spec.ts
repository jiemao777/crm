import { describe, expect, it } from "bun:test";
import type { Db } from "@crm/db";
import { EmailDirection } from "@crm/db";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	MailIngestionService,
	type NormalizedMailMessage,
} from "../src/mail/mail-ingestion.service";

const NOOP_AGENT = {
	mailReceived: async () => undefined,
	inquiryChanged: async () => undefined,
} as never;

type IngestionState = {
	threadCreate?: Record<string, unknown>;
	messageCreate?: Record<string, unknown>;
	messageSync?: Record<string, unknown>;
	messageUpdate?: Record<string, unknown>;
	attachmentCreates?: Record<string, unknown>[];
	activityCreate?: Record<string, unknown>;
};

function ingestionDb(
	state: IngestionState,
	existingMessage?: {
		id: string;
		threadId: string;
		bodyHtml: string | null;
		attachmentCount: number;
		zohoMessageId?: string;
		zohoMailboxFolderId?: string;
	},
	racesOnCreate = false,
	knownContact?: { id: string; email: string; companyId: string },
	filedThread?: { companyId: string; contactId: string | null },
	inquiries: string[] = [],
): Db {
	let messageLookups = 0;
	const fixture = {
		$executeRaw: async () => 1,
		$queryRaw: async () => [],
		mailCopyDeletion: {
			findUnique: async () => null,
			deleteMany: async () => ({ count: 0 }),
		},
		zohoMailboxFolder: {
			findFirst: async (args: { where: { id: string; kind: string } }) =>
				args.where.id === "inbox-folder" && args.where.kind === "INBOX"
					? { id: "inbox-folder" }
					: null,
		},
		user: { findMany: async () => [] },
		zohoMailbox: { findMany: async () => [] },
		suppressedDomain: { findMany: async () => [] },
		suppressedContact: { findMany: async () => [] },
		contact: {
			findMany: async () => (knownContact ? [knownContact] : []),
			findFirst: async () => knownContact ?? null,
			updateMany: async () => ({ count: knownContact ? 1 : 0 }),
		},
		company: {
			findMany: async () => [],
			updateMany: async () => ({ count: knownContact ? 1 : 0 }),
		},
		deal: {
			findMany: async () => inquiries.map((id) => ({ id })),
			updateMany: async () => ({ count: inquiries.length }),
		},
		emailMessage: {
			findUnique: async (args?: { where: { id?: string } }) => {
				if (args?.where.id)
					return {
						rfcMessageId:
							state.messageCreate?.rfcMessageId ?? "buyer-1@example.test",
						inReplyToRfcMessageId:
							state.messageCreate?.inReplyToRfcMessageId ?? null,
					};
				messageLookups += 1;
				if (!existingMessage || (racesOnCreate && messageLookups === 1)) {
					return null;
				}
				return {
					id: existingMessage.id,
					threadId: existingMessage.threadId,
					bodyHtml: existingMessage.bodyHtml,
					zohoMessageId: existingMessage.zohoMessageId,
					zohoMailboxFolderId: existingMessage.zohoMailboxFolderId,
					_count: { attachments: existingMessage.attachmentCount },
					thread: { companyId: null, contactId: null },
				};
			},
			findFirst: async () => null,
			findMany: async () => [],
			updateMany: async () => ({ count: 0 }),
			create: async (args: { data: Record<string, unknown> }) => {
				state.messageCreate = args.data;
				if (racesOnCreate) throw { code: "P2002" };
				return { id: "message-1" };
			},
			update: async (args: { data: Record<string, unknown> }) => {
				state.messageUpdate = args.data;
				return { id: existingMessage?.id ?? "message-1" };
			},
			aggregate: async () => ({
				_count: { _all: 1 },
				_min: { sentAt: new Date("2026-08-24T10:00:00.000Z") },
				_max: { sentAt: new Date("2026-08-24T10:00:00.000Z") },
			}),
		},
		emailMessageSync: {
			findFirst: async () => null,
			create: async (args: { data: Record<string, unknown> }) => {
				state.messageSync = args.data;
				return { count: 1 };
			},
		},
		emailAttachment: {
			createMany: async (args: { data: Record<string, unknown>[] }) => {
				state.attachmentCreates = args.data;
				return { count: args.data.length };
			},
		},
		emailThread: {
			findUnique: async () =>
				filedThread
					? {
							id: "thread-1",
							companyId: filedThread.companyId,
							contactId: filedThread.contactId,
							activity: { dealId: null },
						}
					: null,
			create: async (args: { data: Record<string, unknown> }) => {
				state.threadCreate = args.data;
				return { id: "thread-1" };
			},
			update: async () => ({ id: "thread-1" }),
		},
		activity: {
			findUnique: async () => null,
			create: async (args: { data: Record<string, unknown> }) => {
				state.activityCreate = args.data;
				return { id: "activity-1" };
			},
		},
	} as unknown as Db;
	Object.assign(fixture, {
		$transaction: async (callback: (tx: Db) => Promise<unknown>) =>
			callback(fixture),
	});
	return fixture;
}

function message(): NormalizedMailMessage {
	return {
		rfcMessageId: "buyer-1@example.test",
		rootMessageId: "buyer-1@example.test",
		subject: "New glass inquiry",
		from: { email: "buyer@gmail.com", name: "Buyer" },
		recipients: [{ email: "sales@example.test", name: null, kind: "to" }],
		body: "Please quote 500 tumblers.",
		bodyHtml: null,
		sentAt: new Date("2026-08-24T10:00:00.000Z"),
		direction: EmailDirection.INBOUND,
		providerMessageId: "gmail-1",
		folderId: null,
		isRead: false,
		starred: false,
		attachments: [],
	};
}

describe("mailbox ingestion", () => {
	it("updates an existing Gmail copy when its current labels no longer include INBOX", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(state, {
			id: "message-1",
			threadId: "thread-1",
			bodyHtml: null,
			attachmentCount: 0,
		});
		let update: unknown;
		Object.assign(db.emailMessageSync, {
			findFirst: async () => ({ id: "gmail-copy", inbox: true }),
			update: async (input: unknown) => {
				update = input;
				return { id: "gmail-copy" };
			},
		});
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			NOOP_AGENT,
		);
		const mailbox = await ingestion.forMailbox({
			source: "gmail",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});
		await mailbox.ingest({ ...message(), inbox: false });
		expect(update).toMatchObject({
			where: { id: "gmail-copy" },
			data: { inbox: false, providerMessageId: "gmail-1" },
		});
	});
	it("keeps live-mail classification when reminders are disabled or muted", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(state);
		let preferenceReads = 0;
		Object.assign(db, {
			mailPreference: {
				findUnique: async () => {
					preferenceReads++;
					return { settings: { newMailNotifications: false } };
				},
			},
		});
		let triggered = 0;
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			{
				mailReceived: async () => {
					triggered++;
				},
			} as never,
			{
				applyForIncoming: async () => ({
					notificationsMuted: true,
					blacklisted: false,
				}),
			} as never,
		);
		const mailbox = await ingestion.forMailbox({
			source: "gmail",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});
		await mailbox.ingest({ ...message(), inbox: true });
		expect(triggered).toBe(1);
		expect(preferenceReads).toBe(0);
		expect(state.messageCreate).toMatchObject({
			syncs: { create: { inbox: true } },
		});
	});

	it("blocks Agent intake for blacklisted incoming mail", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(state);
		let triggered = 0;
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			{
				mailReceived: async () => {
					triggered++;
				},
			} as never,
			{
				applyForIncoming: async () => ({
					notificationsMuted: true,
					blacklisted: true,
				}),
			} as never,
		);
		const mailbox = await ingestion.forMailbox({
			source: "gmail",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});
		await mailbox.ingest({ ...message(), inbox: true });
		expect(triggered).toBe(0);
	});

	it("keeps imports quiet and never fabricates a provider inbox fact", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(state);
		let triggered = 0;
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			{
				mailReceived: async () => {
					triggered++;
				},
			} as never,
		);
		const mailbox = await ingestion.forMailbox({
			source: "import",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});
		await mailbox.ingest({ ...message(), inbox: true });
		expect(triggered).toBe(0);
		expect(state.activityCreate).toBeUndefined();
		expect(state.messageCreate).toMatchObject({
			syncs: { create: { source: "import", inbox: false } },
		});
	});

	it("derives the inbox fact from the matching account folder", async () => {
		for (const kind of ["INBOX", "OTHER"] as const) {
			const state: IngestionState = {};
			const db = ingestionDb(state);
			let requested: unknown;
			Object.assign(db, {
				mailboxAccountFolder: {
					findFirst: async (input: unknown) => {
						requested = input;
						return { kind };
					},
				},
			});
			const ingestion = new MailIngestionService(
				db,
				new ActivityStampService(db),
				NOOP_AGENT,
			);
			const mailbox = await ingestion.forMailbox({
				source: "zoho",
				userId: "member-1",
				mailboxAddress: "sales@example.test",
				mailboxAccountId: "owned-account",
				autoCreate: false,
			});
			await mailbox.ingest({
				...message(),
				folderId: "owned-folder",
				inbox: true,
			});
			expect(requested).toEqual({
				where: { id: "owned-folder", mailboxAccountId: "owned-account" },
				select: { kind: true },
			});
			expect(state.messageCreate).toMatchObject({
				syncs: { create: { inbox: kind === "INBOX" } },
			});
		}
	});
	it("keeps the received copy of a self-addressed sent message", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(state, {
			id: "message-1",
			threadId: "thread-1",
			bodyHtml: null,
			attachmentCount: 0,
			zohoMessageId: "164",
			zohoMailboxFolderId: "sent-folder",
		});
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			NOOP_AGENT,
		);
		const mailbox = await ingestion.forMailbox({
			source: "zoho",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});
		await mailbox.ingest({
			...message(),
			from: { email: "sales@example.test", name: null },
			direction: EmailDirection.OUTBOUND,
			providerMessageId: "796",
			folderId: "inbox-folder",
		});
		expect(state.messageCreate).toBeUndefined();
		expect(state.messageUpdate).toEqual({
			zohoMessageId: "796",
			zohoMailboxFolderId: "inbox-folder",
		});
	});

	it("does not replace a received self-mail copy with its Sent-folder copy", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(state, {
			id: "message-1",
			threadId: "thread-1",
			bodyHtml: null,
			attachmentCount: 0,
			zohoMessageId: "796",
			zohoMailboxFolderId: "inbox-folder",
		});
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			NOOP_AGENT,
		);
		const mailbox = await ingestion.forMailbox({
			source: "zoho",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});
		await mailbox.ingest({
			...message(),
			from: { email: "sales@example.test", name: null },
			direction: EmailDirection.OUTBOUND,
			providerMessageId: "164",
			folderId: "sent-folder",
		});
		expect(state.messageUpdate).toBeUndefined();
	});
	it("stores an unmatched Gmail message for later filing", async () => {
		const state: IngestionState = {};
		let reported: Record<string, unknown> | undefined;
		const db = ingestionDb(state);
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			{
				mailReceived: async (input: Record<string, unknown>) => {
					reported = input;
				},
			} as never,
		);
		const mailbox = await ingestion.forMailbox({
			source: "gmail",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});

		const result = await mailbox.ingest(message());

		expect(result).toEqual({
			status: "written",
			threadId: "thread-1",
			messageId: "message-1",
			linked: false,
		});
		expect(state.threadCreate).toMatchObject({
			rootMessageId: "buyer-1@example.test",
			companyId: null,
			contactId: null,
		});
		expect(state.messageCreate).toMatchObject({
			threadId: "thread-1",
			rfcMessageId: "buyer-1@example.test",
			gmailMessageId: "gmail-1",
			direction: EmailDirection.INBOUND,
		});
		expect(state.activityCreate).toMatchObject({
			emailThreadId: "thread-1",
			companyId: null,
			contactId: null,
		});
		expect(reported).toEqual({
			threadId: "thread-1",
			userId: "member-1",
			allowCreate: false,
		});
	});

	it("merges richer Zoho data into a message already stored by Gmail", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(state, {
			id: "message-1",
			threadId: "thread-1",
			bodyHtml: null,
			attachmentCount: 0,
		});
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			NOOP_AGENT,
		);
		const mailbox = await ingestion.forMailbox({
			source: "zoho",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});

		const result = await mailbox.ingest({
			...message(),
			bodyHtml: "<p>Please quote 500 tumblers.</p>",
			providerMessageId: "42",
			folderId: "inbox-folder",
			attachments: [
				{
					filename: "drawing.pdf",
					mimeType: "application/pdf",
					size: 7,
					content: Buffer.from("drawing"),
					contentId: null,
				},
			],
		});

		expect(result).toEqual({
			status: "existing",
			threadId: "thread-1",
			messageId: "message-1",
			linked: false,
			firstMailboxCopy: true,
		});
		expect(state.messageCreate).toBeUndefined();
		expect(state.messageSync).toEqual({
			providerSent: null,
			messageId: "message-1",
			direction: EmailDirection.INBOUND,
			customerReplyEvent: { create: { receivedAt: null } },
			inbox: false,
			userId: "member-1",
			source: "zoho",
			mailboxAddress: "sales@example.test",
			providerMessageId: "42",
			mailboxAccountId: undefined,
			folderId: null,
		});
		expect(state.messageUpdate).toEqual({
			bodyHtml: "<p>Please quote 500 tumblers.</p>",
			zohoMessageId: "42",
			zohoMailboxFolderId: "inbox-folder",
		});
		expect(state.attachmentCreates).toHaveLength(1);
	});

	it("stores attachments on the first provider write", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(state);
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			NOOP_AGENT,
		);
		const mailbox = await ingestion.forMailbox({
			source: "zoho",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});

		await mailbox.ingest({
			...message(),
			providerMessageId: "43",
			folderId: "inbox-folder",
			attachments: [
				{
					filename: "specification.pdf",
					mimeType: "application/pdf",
					size: 13,
					content: Buffer.from("specification"),
					contentId: null,
				},
			],
		});

		expect(state.messageCreate?.attachments).toEqual({
			create: [
				expect.objectContaining({
					filename: "specification.pdf",
					content: Buffer.from("specification"),
				}),
			],
		});
		expect(state.attachmentCreates).toBeUndefined();
	});

	it("joins the winner when two providers store the same message", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(
			state,
			{
				id: "winning-message",
				threadId: "thread-1",
				bodyHtml: null,
				attachmentCount: 0,
			},
			true,
		);
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			NOOP_AGENT,
		);
		const mailbox = await ingestion.forMailbox({
			source: "zoho",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});

		const result = await mailbox.ingest(message());

		expect(result).toMatchObject({
			status: "existing",
			messageId: "winning-message",
		});
		expect(state.messageSync).toEqual({
			messageId: "winning-message",
			providerSent: null,
			direction: EmailDirection.INBOUND,
			customerReplyEvent: { create: { receivedAt: null } },
			inbox: false,
			userId: "member-1",
			source: "zoho",
			mailboxAddress: "sales@example.test",
			providerMessageId: "gmail-1",
			mailboxAccountId: undefined,
			folderId: null,
		});
	});

	it("leaves identity interpretation to the Agent", async () => {
		const state: IngestionState = {};
		let reported: Record<string, unknown> | undefined;
		const db = ingestionDb(state, undefined, false, {
			id: "contact-1",
			email: "buyer@gmail.com",
			companyId: "company-1",
		});
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			{
				mailReceived: async (input: Record<string, unknown>) => {
					reported = input;
				},
			} as never,
		);
		const mailbox = await ingestion.forMailbox({
			source: "gmail",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});

		const result = await mailbox.ingest({
			...message(),
			body: "Regarding INQ-2026-001, please confirm the price.",
		});

		expect(result.linked).toBe(false);
		expect(state.activityCreate).toMatchObject({
			companyId: null,
			contactId: null,
		});
		expect(reported).toMatchObject({ threadId: "thread-1" });
	});

	it("links a filed thread's message to the inquiry its INQ number names", async () => {
		const state: IngestionState = {};
		let reported: Record<string, unknown> | undefined;
		const db = ingestionDb(
			state,
			undefined,
			false,
			undefined,
			{ companyId: "company-1", contactId: "contact-1" },
			["inquiry-1"],
		);
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			{
				mailReceived: async (input: Record<string, unknown>) => {
					reported = input;
				},
				inquiryChanged: async () => undefined,
			} as never,
		);
		const mailbox = await ingestion.forMailbox({
			source: "gmail",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});

		const result = await mailbox.ingest({
			...message(),
			body: "Regarding INQ-2026-001, please confirm the price.",
		});

		expect(result.linked).toBe(true);
		expect(state.activityCreate).toMatchObject({
			companyId: "company-1",
			contactId: "contact-1",
			dealId: "inquiry-1",
		});
		expect(reported).toBeUndefined();
	});

	it("leaves the inquiry unset when the INQ number is ambiguous", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(
			state,
			undefined,
			false,
			undefined,
			{ companyId: "company-1", contactId: "contact-1" },
			["inquiry-1", "inquiry-2"],
		);
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			NOOP_AGENT,
		);
		const mailbox = await ingestion.forMailbox({
			source: "gmail",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});

		const result = await mailbox.ingest({
			...message(),
			body: "Regarding INQ-2026-001, please confirm the price.",
		});

		expect(result.linked).toBe(true);
		expect(state.activityCreate).toMatchObject({
			companyId: "company-1",
			dealId: null,
		});
	});

	it("backfills originalRfcMessageId when merging an existing message", async () => {
		const state: IngestionState = {};
		const db = ingestionDb(state, {
			id: "existing-1",
			threadId: "thread-1",
			bodyHtml: "<p>hello</p>",
			attachmentCount: 0,
		});
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			NOOP_AGENT,
		);
		const mailbox = await ingestion.forMailbox({
			source: "zoho",
			userId: "member-1",
			mailboxAddress: "sales@example.test",
			autoCreate: false,
		});

		await mailbox.ingest({
			...message(),
			originalRfcMessageId: "<Buyer-1@Example.Test>",
			replyReferences: "<Root@Example.Test>",
		});

		expect(state.messageUpdate).toMatchObject({
			originalRfcMessageId: "<Buyer-1@Example.Test>",
			replyReferences: "<Root@Example.Test>",
		});
	});
});
