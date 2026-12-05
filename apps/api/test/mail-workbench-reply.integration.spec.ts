import { afterAll, beforeAll, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { plainMailDocument } from "@crm/db/mail-content";
import { withAccess } from "../src/access/access-context";
import { ActivitiesService } from "../src/activities/activities.service";
import type { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { waitingMessages } from "../src/dashboard/action-hub-context";
import { DashboardInsightsService } from "../src/dashboard/dashboard-insights.service";
import {
	MailIngestionService,
	type NormalizedMailMessage,
} from "../src/mail/mail-ingestion.service";
import { setPersonalMailState } from "../src/mail/mail-personal-state";
import { MailWorkService } from "../src/mail-work/mail-work.service";
import { mailInboundEvent } from "../src/mail-work/mail-work-events";
import { mailFixture } from "./support/mail-fixture";

const fixture = mailFixture();
const work = new MailWorkService(db);
const dashboard = new DashboardInsightsService(db);
beforeAll(() => fixture.start(), 30000);
afterAll(() => fixture.stop());

it("orders waiting conversations by their latest visible human message and respects ownership and snoozes", async () => {
	const [me, peer] = fixture.current.actors as [string, string];
	const company = await db.company.create({
		data: { name: "Action hub radar fixture", ownerId: me },
	});
	const now = new Date();
	const ago = (days: number) => new Date(now.getTime() - days * 86400000);
	async function thread(days: number, owner: string) {
		const sentAt = ago(days);
		return db.emailThread.create({
			data: {
				companyId: company.id,
				rootMessageId: randomUUID(),
				firstMessageAt: sentAt,
				lastMessageAt: sentAt,
				messages: {
					create: {
						direction: "OUTBOUND",
						fromEmail: "sender@example.test",
						recipients: [{ kind: "to", email: "buyer@example.test" }],
						sentAt,
						rfcMessageId: randomUUID(),
						syncedByUserId: owner,
					},
				},
			},
		});
	}
	const list = () => waitingMessages(db, me, { id: company.id }, now);
	try {
		const tracked = await thread(6, me);
		await db.mailWork.create({
			data: {
				threadId: tracked.id,
				ownerId: me,
				status: "WAITING",
				updatedAt: ago(5),
			},
		});
		const older = await thread(9, me);
		const newer = await thread(5, me);
		await thread(1, me);
		await thread(5, peer);
		await thread(32, me);
		await db.emailMessage.create({
			data: {
				direction: "INBOUND",
				autoResponse: true,
				fromEmail: "buyer@example.test",
				recipients: [],
				threadId: older.id,
				sentAt: now,
				rfcMessageId: randomUUID(),
				syncedByUserId: me,
			},
		});
		await db.emailThread.update({
			where: { id: older.id },
			data: { lastMessageAt: now },
		});
		expect((await list()).map((row) => row.threadId)).toEqual([
			tracked.id,
			older.id,
			newer.id,
		]);
		await db.mailWork.update({
			where: { threadId: tracked.id },
			data: { snoozedUntil: new Date(+now + 86400000) },
		});
		await db.emailMessage.create({
			data: {
				direction: "INBOUND",
				fromEmail: "buyer@example.test",
				recipients: [],
				threadId: newer.id,
				sentAt: now,
				rfcMessageId: randomUUID(),
				syncedByUserId: me,
			},
		});
		expect((await list()).map((row) => row.threadId)).toEqual([older.id]);
		expect(await waitingMessages(db, me, null, now)).toEqual([]);
	} finally {
		await db.emailThread.deleteMany({ where: { companyId: company.id } });
		await db.company.delete({ where: { id: company.id } });
	}
});

it("records a completed task's result and next follow-up once even if submitted twice", async () => {
	const [me, peer] = fixture.current.actors as [string, string];
	const service = new ActivitiesService(db, new ActivityStampService(db));
	const company = await db.company.create({
		data: { name: "Action hub completion fixture", ownerId: me },
	});
	try {
		const task = await db.activity.create({
			data: {
				type: "TASK",
				createdById: me,
				companyId: company.id,
				subject: "Confirm delivery",
			},
		});
		const due = new Date(Date.now() + 86400000);
		await expect(
			withAccess(
				{
					userId: peer,
					grants: [],
					scopes: {},
					writeScopes: { Activity: { id: { in: [] } } },
				},
				() => service.reschedule(task.id, due, peer),
			),
		).rejects.toThrow();
		expect((await service.reschedule(task.id, due, me)).dueAt).toBe(
			due.toISOString(),
		);
		const result = {
			note: "Confirmed",
			followUpDueAt: new Date(Date.now() + 3 * 86400000).toISOString(),
		};
		await Promise.all([
			service.complete(task.id, true, me, result),
			service.complete(task.id, true, me, result),
		]);
		expect(
			await db.activity.count({
				where: { companyId: company.id, type: "NOTE", body: result.note },
			}),
		).toBe(1);
		expect(
			await db.activity.count({
				where: {
					companyId: company.id,
					type: "TASK",
					completedAt: null,
					dueAt: new Date(result.followUpDueAt),
				},
			}),
		).toBe(1);
		await expect(service.reschedule(task.id, due, me)).rejects.toThrow();
	} finally {
		await db.activity.deleteMany({ where: { companyId: company.id } });
		await db.company.delete({ where: { id: company.id } });
	}
});

it("automatically tracks a known customer's new subject through delivery, successful reply, trash and redelivery", async () => {
	const [owner, peer] = fixture.current.actors as [string, string];
	const buyer = "purchasing@workbench-buyer.test";
	const mailboxAddress = "sender@example.test";
	const company = await db.company.create({
		data: { name: "Automatic reply fixture", ownerId: owner, email: buyer },
	});
	const agent = {
		mailReceived: async () => undefined,
	} as unknown as AgentTriggerService;
	const ingestion = new MailIngestionService(
		db,
		new ActivityStampService(db),
		agent,
	);
	await ingestion.onModuleInit();
	const settings = {
		source: "gmail" as const,
		userId: owner,
		mailboxAddress,
		autoCreate: false,
	};
	const mailbox = await ingestion.forMailbox(settings);
	const root = randomUUID();
	const message = (
		patch: Partial<NormalizedMailMessage> = {},
	): NormalizedMailMessage => ({
		rfcMessageId: randomUUID(),
		rootMessageId: root,
		subject: "Buyer question",
		direction: "INBOUND",
		from: { email: buyer, name: "Buyer" },
		recipients: [{ email: mailboxAddress, name: null, kind: "to" }],
		body: "Please confirm",
		bodyHtml: null,
		sentAt: new Date(),
		receivedAt: new Date(),
		inbox: true,
		isRead: false,
		starred: false,
		providerMessageId: randomUUID(),
		folderId: null,
		attachments: [],
		...patch,
	});
	const threads = new Set<string>();
	const deliver = async (mail: NormalizedMailMessage, session = mailbox) => {
		const result = await session.ingest(mail);
		threads.add(result.threadId);
		return result;
	};
	const queue = async () =>
		(await work.list({ view: "mine", focus: "reply", team: false }, owner))
			.rows;
	try {
		for (const patch of [
			{ from: { email: "stranger@workbench-buyer.test", name: null } },
			{ receivedAt: new Date(0) },
			{ inbox: false },
			{ autoResponse: true },
		])
			await deliver(message({ ...patch, rootMessageId: randomUUID() }));
		const historical = await ingestion.forMailbox({
			...settings,
			skipAutomation: true,
		});
		await deliver(message({ rootMessageId: randomUUID() }), historical);
		expect(await queue()).toHaveLength(0);
		const first = message();
		const arrived = await deliver(first);
		expect((await queue()).map((row) => row.messageId)).toEqual([
			arrived.messageId,
		]);
		expect((await work.summary(peer)).needsReply).toBe(0);
		await deliver(first);
		type Draft = { id: string; contentVersion: number };
		const compose = await fixture.rpc<{ draft: Draft }>(
			"google.startCompose",
			{ mode: "REPLY", messageId: arrived.messageId },
			true,
		);
		expect(compose.status).toBe(200);
		const saved = await fixture.rpc<Draft>(
			"google.saveDraft",
			{
				draftId: compose.data.draft.id,
				expectedContentVersion: compose.data.draft.contentVersion,
				threadId: arrived.threadId,
				composeMode: "REPLY",
				originMessageId: arrived.messageId,
				to: [{ email: buyer }],
				subject: "Re: Buyer question",
				editorDocument: plainMailDocument("Confirmed"),
			},
			true,
		);
		expect(saved.status).toBe(200);
		expect(await queue()).toHaveLength(1);
		expect(
			(
				await fixture.rpc(
					"google.sendDraft",
					{
						draftId: saved.data.id,
						expectedContentVersion: saved.data.contentVersion,
						expectedAttachmentIds: [],
						expectedSender: mailboxAddress,
					},
					true,
				)
			).status,
		).toBe(200);
		await deliver(first);
		expect(await queue()).toHaveLength(0);
		await db.mailWork.delete({ where: { threadId: arrived.threadId } });
		await deliver(first);
		expect(
			(
				await db.mailWork.findUniqueOrThrow({
					where: { threadId: arrived.threadId },
				})
			).status,
		).toBe("WAITING");
		await deliver(
			message({ from: { email: "outsider@workbench-buyer.test", name: null } }),
		);
		expect(await queue()).toHaveLength(0);
		const next = await deliver(
			message({ sentAt: new Date(Date.now() - 86400000) }),
		);
		expect((await queue()).map((row) => row.messageId)).toEqual([
			next.messageId,
		]);
		expect(
			(await dashboard.insights(owner, { scope: "me", period: "week" }))
				.inboundMail.items[0]?.messageId,
		).toBe(next.messageId);
		await setPersonalMailState(db, [arrived.threadId], owner, {
			deletedAt: new Date(),
		});
		expect(await queue()).toHaveLength(0);
		const newest = await deliver(message());
		expect((await queue()).map((row) => row.messageId)).toEqual([
			newest.messageId,
		]);
		const folder = await db.zohoMailboxFolder.findFirstOrThrow({
			where: { kind: "INBOX", mailbox: { userId: owner } },
		});
		const imap = await ingestion.forMailbox({ ...settings, source: "zoho" });
		const contact = await db.contact.create({
			data: {
				firstName: "Buyer colleague",
				companyId: company.id,
				email: "colleague@workbench-buyer.test",
			},
		});
		try {
			const mail = message({
				rootMessageId: randomUUID(),
				from: { email: contact.email!, name: null },
				folderId: folder.id,
			});
			const imapDelivery = await deliver(mail, imap);
			expect((await queue()).map((row) => row.messageId)).toContain(
				imapDelivery.messageId,
			);
		} finally {
			await db.contact.delete({ where: { id: contact.id } });
		}
	} finally {
		await db.emailThread.deleteMany({ where: { id: { in: [...threads] } } });
		await db.company.delete({ where: { id: company.id } });
	}
}, 30000);

it("hides a trashed conversation for its reader and targets the newest customer reply on its return", async () => {
	const [owner, peer] = fixture.current.actors as [string, string];
	const company = await db.company.create({
		data: { name: "Reply queue fixture", ownerId: owner },
	});
	const now = new Date();
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: randomUUID(),
			companyId: company.id,
			firstMessageAt: now,
			lastMessageAt: now,
		},
	});
	const threadId = thread.id;
	const message = (
		sentAt: Date,
		direction: "INBOUND" | "OUTBOUND" = "INBOUND",
		autoResponse = false,
	) =>
		db.emailMessage.create({
			data: {
				threadId,
				sentAt,
				direction,
				autoResponse,
				rfcMessageId: randomUUID(),
				fromEmail:
					direction === "INBOUND" ? "buyer@example.test" : "owner@example.test",
				recipients: [],
				syncs: {
					create: [owner, peer].map((userId) => ({ userId, source: "zoho" })),
				},
			},
		});
	const preview = async () =>
		(await dashboard.insights(owner, { scope: "me", period: "week" }))
			.inboundMail;
	const queue = async (user = owner) =>
		(
			await work.list(
				{ view: "mine", focus: "reply", team: user === peer },
				user,
			)
		).rows;
	try {
		const original = await message(new Date(now.getTime() - 60000));
		expect((await preview()).items[0]?.messageId).toBe(original.id);
		expect((await work.summary(owner)).needsReply).toBe(0);
		await work.change(
			{ threadId, expectedVersion: null, status: "NEEDS_REPLY" },
			owner,
		);
		await setPersonalMailState(db, [threadId], owner, {
			deletedAt: new Date(),
		});
		expect((await work.summary(owner)).needsReply).toBe(0);
		expect(await queue()).toHaveLength(0);
		expect((await preview()).items).toHaveLength(0);
		expect((await queue(peer))[0]?.messageId).toBe(original.id);
		const automatic = await message(new Date(), "INBOUND", true);
		await mailInboundEvent(db, automatic.id);
		expect((await work.summary(owner)).needsReply).toBe(0);
		const buyer = await message(new Date());
		await mailInboundEvent(db, buyer.id);
		await message(new Date(buyer.sentAt.getTime() + 1000), "OUTBOUND");
		await message(original.sentAt);
		expect((await work.summary(owner)).needsReply).toBe(1);
		expect((await queue())[0]?.messageId).toBe(buyer.id);
		expect((await preview()).items[0]).toMatchObject({
			threadId,
			messageId: buyer.id,
			lastMessageAt: buyer.sentAt.toISOString(),
		});
	} finally {
		await db.emailThread.delete({ where: { id: threadId } });
		await db.company.delete({ where: { id: company.id } });
	}
});
