import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { EmailDraftService } from "../src/google/email-draft.service";
import {
	MailComposeService,
	startComposeInput,
} from "../src/google/mail-compose.service";
import { MailDelivery } from "../src/mail/mail-delivery";
import {
	MailIngestionService,
	type NormalizedMailMessage,
} from "../src/mail/mail-ingestion.service";
import { WebsiteInquiryCapture } from "../src/mail/website-inquiry-capture";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSubmissionError } from "../src/zoho/mail-submission";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const run = `form-mail-${randomUUID()}`;
const owner = `${run}-owner`;
const rep = `${run}-rep`;
const mailbox = `${owner}@example.test`;
const sourceAccount = `${owner}-mailbox`;
const buyer = "buyer@example.test";
const captureFrom = new Date(Date.now() - 60_000);
const rules = {
	mailbox,
	contactSender: "form@example.test",
	contactPrefix: 'Inquiry "',
	inquirySender: "site@example.test",
	inquiryPrefix: "[Inquiry]",
};
class TestCapture extends WebsiteInquiryCapture {
	override async rules(address: string) {
		return address === mailbox
			? { id: WORKSPACE_ID, overdueHours: 24, captureFrom, ...rules }
			: null;
	}
}
const agent = {
	mailReceived: async () => {
		throw Error("Unexpected auto-filing");
	},
};
const ingest = new MailIngestionService(
	db,
	new ActivityStampService(db),
	agent as never,
	undefined,
	undefined,
	undefined,
	undefined,
	new TestCapture(db),
);
const drafts = new EmailDraftService(db, {} as never, {} as never);
const compose = new MailComposeService(db, drafts, new MailLibraryService(db));
const ledger = new MailDelivery(db, {} as never);

function source(): NormalizedMailMessage {
	const rfc = `${run}-${randomUUID()}@example.test`;
	return {
		rfcMessageId: rfc,
		rootMessageId: rfc,
		subject: "[Inquiry] sample",
		from: { email: rules.inquirySender, name: null },
		recipients: [{ email: mailbox, kind: "to", name: null }],
		body: `Name: Buyer\nEmail: ${buyer}\n\nMessage:\nA quote please.`,
		bodyHtml: null,
		sentAt: new Date(),
		direction: "INBOUND",
		providerMessageId: rfc,
		folderId: null,
		inbox: true,
		isRead: false,
		starred: false,
		attachments: [],
	};
}

async function assign(mail = source(), assigned = true) {
	const session = await ingest.forMailbox({
		source: "gmail",
		userId: owner,
		mailboxAccountId: sourceAccount,
		mailboxAddress: mailbox,
		autoCreate: true,
	});
	const result = await session.ingest(mail);
	const repeated = await session.ingest(mail);
	expect(repeated.messageId).toBe(result.messageId);
	const inquiry = await db.websiteInquiry.findUniqueOrThrow({
		where: { messageId: result.messageId },
	});
	expect(inquiry.status).toBe("UNASSIGNED");
	expect(inquiry.sourceAccountId).toBe(sourceAccount);
	expect(
		await db.mailAutoReplyEvent.count({
			where: { messageId: result.messageId },
		}),
	).toBe(0);
	if (!assigned) return { ...result, rfc: mail.rfcMessageId };
	await db.emailMessageSync.create({
		data: {
			userId: rep,
			messageId: result.messageId,
			source: "crm-distribution",
			inbox: true,
			direction: "INBOUND",
			providerSent: false,
		},
	});
	await db.websiteInquiry.update({
		where: { messageId: result.messageId },
		data: { status: "ASSIGNED", ownerId: rep, assignedAt: new Date() },
	});
	await db.mailWork.create({
		data: {
			threadId: result.threadId,
			lastInboundId: result.messageId,
			ownerId: rep,
			status: "NEEDS_REPLY",
		},
	});
	return { ...result, rfc: mail.rfcMessageId };
}

async function claim(draftId: string) {
	const draft = await db.emailDraft.findUniqueOrThrow({
		where: { id: draftId },
		include: { attachments: true },
	});
	return db.$transaction((tx) =>
		ledger.claim(tx, { ...draft, contentVersion: "fixture" }),
	);
}

beforeAll(async () => {
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			name: "Form test",
			slug: "form-test",
			createdAt: new Date(),
		},
		update: {},
	});
	for (const id of [owner, rep]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "admin",
				createdAt: new Date(),
			},
		});
		await db.mailboxAccount.create({
			data: {
				id: `${id}-mailbox`,
				userId: id,
				email: `${id}@example.test`,
				provider: "IMAP",
				smtpHost: "smtp.example.test",
				encryptedPassword: "fixture",
			},
		});
	}
});
afterAll(async () => {
	await db.accessAudit.deleteMany({ where: { actorId: { in: [rep, owner] } } });
	await db.emailThread.deleteMany({
		where: { rootMessageId: { startsWith: run } },
	});
	await db.user.deleteMany({ where: { id: { in: [rep, owner] } } });
});

describe("website inquiry replies", () => {
	const outbound = new MailIngestionService(db, new ActivityStampService(db), {
		mailReceived: async () => undefined,
	} as never);

	async function syncReply(
		form: Awaited<ReturnType<typeof assign>>,
		userId: string,
		provider: "gmail" | "zoho" | "import" = "zoho",
		skipAutomation = false,
		addresses = [buyer],
		sender = `${userId}@example.test`,
		sentAt = new Date(),
	) {
		const session = await outbound.forMailbox({
			source: provider,
			userId,
			mailboxAccountId: `${userId}-mailbox`,
			mailboxAddress: `${userId}@example.test`,
			autoCreate: false,
			skipAutomation,
		});
		const mail: NormalizedMailMessage = {
			...source(),
			rootMessageId: form.rfc,
			inReplyTo: form.rfc,
			from: { email: sender, name: null },
			recipients: addresses.map((email) => ({ email, name: null, kind: "cc" })),
			direction: "OUTBOUND",
			zohoSent: provider === "zoho",
			gmailSent: provider === "gmail",
			sentAt,
		};
		await session.ingest(mail);
		await session.ingest(mail);
		return mail.sentAt;
	}

	it("closes a Zoho Sent reply once and moves only the associated work to waiting", async () => {
		const form = await assign();
		const sentAt = await syncReply(form, rep);
		expect(
			await db.websiteInquiry.findUnique({
				where: { messageId: form.messageId },
			}),
		).toMatchObject({
			status: "REPLIED",
			ownerId: rep,
			firstReplyAt: sentAt,
			version: 1,
		});
		expect(
			await db.mailWork.findUnique({ where: { threadId: form.threadId } }),
		).toMatchObject({
			status: "WAITING",
			ownerId: rep,
			waitingAttemptId: null,
		});
		const audit = await db.accessAudit.findMany({
			where: {
				targetId: form.messageId,
				action: "websiteInquiry.REPLIED_EXTERNAL",
			},
		});
		expect(audit).toHaveLength(1);
		expect(audit[0]?.after).toMatchObject({ source: "zoho", ownerId: rep });
	});

	it("requires the assigned sender, the real recipient and an incremental provider copy", async () => {
		const form = await assign();
		await syncReply(form, owner, "zoho");
		await syncReply(form, rep, "zoho", false, [buyer, rules.inquirySender]);
		await syncReply(form, rep, "gmail", true);
		await syncReply(form, rep, "import");
		await syncReply(form, rep, "zoho", false, [buyer], mailbox);
		await syncReply(form, rep, "zoho", false, [buyer], undefined, captureFrom);
		await syncReply(form, rep, "zoho", false, ["different@example.test"]);
		expect(
			await db.websiteInquiry.findUnique({
				where: { messageId: form.messageId },
			}),
		).toMatchObject({ status: "ASSIGNED", firstReplyAt: null, version: 0 });
		expect(
			await db.accessAudit.count({ where: { targetId: form.messageId } }),
		).toBe(0);
	});

	it("credits the receiving mailbox owner for an unassigned Gmail reply", async () => {
		const form = await assign(source(), false);
		await db.websiteInquiry.update({
			where: { messageId: form.messageId },
			data: { assignerId: rep },
		});
		await syncReply(form, rep, "gmail");
		const sentAt = await syncReply(form, owner, "gmail");
		expect(
			await db.websiteInquiry.findUnique({
				where: { messageId: form.messageId },
			}),
		).toMatchObject({
			status: "REPLIED",
			ownerId: owner,
			assignerId: null,
			firstReplyAt: sentAt,
			version: 1,
		});
	});

	it("ignores initial history, imports and old provider receipts reappearing after launch", async () => {
		const historical = new MailIngestionService(
			db,
			new ActivityStampService(db),
			{ mailReceived: async () => undefined } as never,
			undefined,
			undefined,
			undefined,
			undefined,
			new TestCapture(db),
		);
		const config = {
			userId: owner,
			mailboxAccountId: sourceAccount,
			mailboxAddress: mailbox,
			autoCreate: false,
		};
		for (const [session, mail] of [
			[
				await historical.forMailbox({
					...config,
					source: "gmail",
					skipAutomation: true,
				}),
				source(),
			],
			[await historical.forMailbox({ ...config, source: "import" }), source()],
			[
				await historical.forMailbox({ ...config, source: "gmail" }),
				{ ...source(), receivedAt: new Date(captureFrom.getTime() - 1) },
			],
			[
				await historical.forMailbox({ ...config, source: "gmail" }),
				{ ...source(), sentAt: new Date(captureFrom.getTime() - 1) },
			],
		] as const) {
			const result = await session.ingest(mail);
			expect(
				await db.websiteInquiry.count({
					where: { messageId: result.messageId },
				}),
			).toBe(0);
		}
	});
	it("binds both reply entry points to the customer and only closes the matching inquiry", async () => {
		const first = await assign();
		const second = await assign({ ...source(), rootMessageId: first.rfc });
		expect(second.threadId).not.toBe(first.threadId);
		for (const mode of ["REPLY", "REPLY_ALL"] as const) {
			const { draft } = await compose.start(
				startComposeInput.parse({ mode, messageId: first.messageId }),
				rep,
			);
			expect(draft.to.map((row) => row.email)).toEqual([buyer]);
			expect(draft.cc).toEqual([]);
			if (mode === "REPLY_ALL") {
				const attempt = await claim(draft.id);
				await ledger.settle(attempt.id, {
					from: `${rep}@example.test`,
					to: [buyer],
					subject: "Quote",
					messageId: attempt.messageId,
					accepted: [buyer],
					rejected: [],
				});
				expect(
					(
						await db.mailWork.findUniqueOrThrow({
							where: { threadId: first.threadId },
						})
					).waitingAttemptId,
				).toBe(attempt.id);
			}
		}
		const closed = await db.websiteInquiry.findUniqueOrThrow({
			where: { messageId: first.messageId },
		});
		expect(closed.status).toBe("REPLIED");
		expect(closed.firstReplyAt).toBeInstanceOf(Date);
		expect(
			(
				await db.websiteInquiry.findUniqueOrThrow({
					where: { messageId: second.messageId },
				})
			).status,
		).toBe("ASSIGNED");
	});

	it("checks the owner again for legacy RFC-only drafts and rejects a site address", async () => {
		const form = await assign();
		const input = {
			to: [{ email: buyer }],
			cc: [],
			bcc: [],
			subject: "Re: sample",
			body: "Quote",
			inReplyTo: `<${form.rfc}>`,
		};
		const wrong = await drafts.save(
			{ ...input, to: [{ email: rules.inquirySender }] },
			rep,
		);
		await expect(claim(wrong.id)).rejects.toThrow("客户邮箱");
		const correct = await drafts.save(input, rep);
		await db.websiteInquiry.update({
			where: { messageId: form.messageId },
			data: { ownerId: owner },
		});
		await expect(claim(correct.id)).rejects.toThrow("归属");
	});

	it("leaves the form open after rejection; partial acceptance only counts when the customer was accepted", async () => {
		const form = await assign();
		const copy = "copy@example.test";
		for (const error of [
			new MailSubmissionError("rejected"),
			new MailSubmissionError("partial", {
				accepted: [copy],
				rejected: [buyer],
			}),
			new MailSubmissionError("partial", {
				accepted: [buyer],
				rejected: [copy],
			}),
		]) {
			const draft = await drafts.save(
				{
					composeMode: "REPLY",
					originMessageId: form.messageId,
					to: [{ email: buyer }],
					cc: [{ email: copy }],
					bcc: [],
					subject: "Quote",
					body: "Reply",
				},
				rep,
			);
			const attempt = await claim(draft.id);
			await ledger.settle(attempt.id, error);
			const state = await db.websiteInquiry.findUniqueOrThrow({
				where: { messageId: form.messageId },
			});
			expect(state.status).toBe(
				error.accepted.includes(buyer) ? "REPLIED" : "ASSIGNED",
			);
			const work = await db.mailWork.findUniqueOrThrow({
				where: { threadId: form.threadId },
			});
			expect(work.status).toBe(
				error.accepted.includes(buyer) ? "WAITING" : "NEEDS_REPLY",
			);
			expect(work.waitingAttemptId).toBeNull();
		}
	});

	it("requires a manually supplied customer address for an ambiguous form", async () => {
		const form = await assign({
			...source(),
			replyTo: [{ email: "other@example.test", name: null }],
		});
		const { draft } = await compose.start(
			startComposeInput.parse({ mode: "REPLY", messageId: form.messageId }),
			rep,
		);
		expect(draft.to).toEqual([]);
		const input = {
			threadId: form.threadId,
			inReplyTo: `<${form.rfc}>`,
			cc: [],
			bcc: [],
			body: "Reply",
			subject: "Re: sample",
		};
		const submitted = await drafts.save(
			{ ...input, to: [{ email: buyer }] },
			rep,
		);
		const attempt = await claim(submitted.id);
		await ledger.settle(attempt.id, {
			from: `${rep}@example.test`,
			to: [buyer],
			subject: "Reply",
			messageId: attempt.messageId,
			accepted: [buyer],
			rejected: [],
		});
		const state = await db.websiteInquiry.findUniqueOrThrow({
			where: { messageId: form.messageId },
		});
		expect(state.customerEmail).toBe(buyer);
		expect(state.status).toBe("REPLIED");
	});
});
