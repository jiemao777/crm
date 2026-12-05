import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { CustomerMailReplyTaskCompletionService } from "../src/companies/customer-mail-reply-task-completion.service";
import { CustomerMailReplyTaskEventsService } from "../src/companies/customer-mail-reply-task-events.service";
import { CustomerMailReplyTaskGenerationService } from "../src/companies/customer-mail-reply-task-generation.service";
import { CustomerMailReplyTaskReconcileService } from "../src/companies/customer-mail-reply-task-reconcile.service";
import { CustomerMailReplyTaskRunnerService } from "../src/companies/customer-mail-reply-task-runner.service";
import { customerMailReplyTaskAuthorizedScope } from "../src/companies/customer-mail-reply-task-scope";
import { CustomerMailReplyTaskSettingsService } from "../src/companies/customer-mail-reply-task-settings.service";
import { CustomerMailReplyTasksService } from "../src/companies/customer-mail-reply-tasks.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	MailIngestionService,
	type NormalizedMailMessage,
} from "../src/mail/mail-ingestion.service";

test("mail reply records deduplicate a mailbox copy and retain task snapshots after source deletion", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw new Error("Owned disposable database required");
	const token = randomUUID();
	const userId = `reply-model-${token}`;
	const now = new Date();
	let ruleId = "";
	let threadId = "";
	let companyId = "";
	try {
		await db.user.create({
			data: {
				id: userId,
				name: "Owned reply model user",
				email: `${token}@example.test`,
			},
		});
		const rule = await db.customerMailReplyTaskRule.create({
			data: {
				name: "Owned reply model",
				description: "",
				enabled: false,
				executorMode: "MEMBER",
				memberIds: [userId],
				target: { mode: "ALL" },
				effectiveTime: {
					timeZone: "Asia/Shanghai",
					weekdays: [1],
					start: "00:00",
					end: "23:59",
				},
				deadlineMinutes: 720,
				reminderMinutes: 30,
				createdById: userId,
				configuredById: userId,
			},
		});
		ruleId = rule.id;
		const thread = await db.emailThread.create({
			data: { rootMessageId: token, firstMessageAt: now, lastMessageAt: now },
		});
		threadId = thread.id;
		const message = await db.emailMessage.create({
			data: {
				threadId,
				rfcMessageId: `<${token}@example.test>`,
				direction: "INBOUND",
				fromEmail: "owned-sender@example.test",
				recipients: [],
				sentAt: now,
			},
		});
		const sync = await db.emailMessageSync.create({
			data: { messageId: message.id, userId, source: "gmail", inbox: true },
		});
		const event = { sourceSyncId: sync.id, receivedAt: now };
		const events = await Promise.allSettled([
			db.customerMailReplyEvent.create({ data: event }),
			db.customerMailReplyEvent.create({ data: event }),
		]);
		expect(
			events.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			events.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		expect(
			await db.customerMailReplyEvent.count({
				where: { sourceSyncId: sync.id },
			}),
		).toBe(1);
		const data = {
			ruleId,
			sourceSyncId: sync.id,
			inboundSyncKey: sync.id,
			sourceMessageId: message.id,
			sourceRfcMessageId: message.rfcMessageId,
			sourceMailboxOwnerId: userId,
			companyId: `owned-company-snapshot-${token}`,
			executorId: userId,
			ruleVersion: 1,
			receivedAt: now,
			dueAt: new Date(now.getTime() + 720 * 60000),
			reminderAt: new Date(now.getTime() + 690 * 60000),
		};
		const tasks = await Promise.allSettled([
			db.customerMailReplyTask.create({ data }),
			db.customerMailReplyTask.create({ data }),
		]);
		expect(
			tasks.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(tasks.filter((result) => result.status === "rejected")).toHaveLength(
			1,
		);
		expect(await db.customerMailReplyTask.count({ where: { ruleId } })).toBe(1);
		await db.emailMessageSync.delete({ where: { id: sync.id } });
		const retained = await db.customerMailReplyTask.findFirstOrThrow({
			where: { ruleId },
		});
		expect(retained.sourceSyncId).toBeNull();
		expect(retained.inboundSyncKey).toBe(sync.id);
		expect(retained.sourceMessageId).toBe(message.id);
		expect(retained.sourceRfcMessageId).toBe(message.rfcMessageId);
		expect(retained.receivedAt.toISOString()).toBe(now.toISOString());
		expect(
			await db.customerMailReplyEvent.count({
				where: { sourceSyncId: sync.id },
			}),
		).toBe(0);
		const duplicateAfterDeletion = await Promise.allSettled([
			db.customerMailReplyTask.create({
				data: { ...data, sourceSyncId: null, ruleVersion: 2 },
			}),
		]);
		expect(duplicateAfterDeletion[0]?.status).toBe("rejected");
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			{
				mailReceived: async () => undefined,
				inquiryChanged: async () => undefined,
			} as never,
		);
		const mail: NormalizedMailMessage = {
			rfcMessageId: message.rfcMessageId,
			rootMessageId: token,
			subject: null,
			from: { email: message.fromEmail, name: null },
			recipients: [],
			body: "",
			bodyHtml: null,
			sentAt: now,
			direction: "INBOUND",
			providerMessageId: token,
			folderId: null,
			isRead: true,
			starred: false,
			attachments: [],
		};
		const session = await ingestion.forMailbox({
			source: "gmail",
			userId,
			mailboxAddress: `${token}@example.test`,
			autoCreate: false,
			skipRules: true,
		});
		await session.ingest(mail);
		expect(await db.customerMailReplyEvent.count()).toBe(1);
		expect(
			(await db.customerMailReplyEvent.findFirstOrThrow()).receivedAt,
		).toBeNull();
		await session.ingest(mail);
		expect(await db.customerMailReplyEvent.count()).toBe(1);
		const imported = await ingestion.forMailbox({
			source: "import",
			userId,
			mailboxAddress: `${token}@example.test`,
			autoCreate: false,
		});
		await imported.ingest(mail);
		expect(await db.customerMailReplyEvent.count()).toBe(1);
		const providerReceivedAt = new Date("2026-10-05T02:03:04.000Z");
		const fresh = await session.ingest({
			...mail,
			receivedAt: providerReceivedAt,
			rfcMessageId: `<${token}-new@example.test>`,
		});
		expect(fresh.status).toBe("written");
		expect(await db.customerMailReplyEvent.count()).toBe(2);
		expect(
			(
				await db.customerMailReplyEvent.findFirstOrThrow({
					where: { sourceSync: { messageId: fresh.messageId } },
				})
			).receivedAt?.toISOString(),
		).toBe(providerReceivedAt.toISOString());
		const quiet = await ingestion.forMailbox({
			source: "gmail",
			userId,
			mailboxAddress: `${token}@example.test`,
			autoCreate: false,
			skipRules: true,
			skipAutomation: true,
		});
		await quiet.ingest({
			...mail,
			rfcMessageId: `<${token}-quiet@example.test>`,
		});
		expect(await db.customerMailReplyEvent.count()).toBe(2);
		await ensureWorkspaceMembership(userId);
		await db.member.update({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
			data: { role: "owner" },
		});
		const service = new CustomerMailReplyTaskSettingsService(db);
		const raw = {
			mode: "update" as const,
			id: ruleId,
			version: 1,
			taskType: "REPLY_EMAIL" as const,
			name: "Owned saved reply rule",
			description: "",
			enabled: true,
			executors: { mode: "MEMBER" as const, memberIds: [userId] },
			target: { mode: "ALL" as const },
			effectiveTime: {
				timeZone: "Asia/Shanghai",
				weekdays: [1],
				start: "00:00",
				end: "23:59",
			},
			deadline: { hours: 12, minutes: 0 },
			reminderMinutes: 30,
		};
		const saved = await service.save(userId, raw);
		expect(saved.version).toBe(2);
		expect(saved.deadlineMinutes).toBe(720);
		expect(saved.configuredById).toBe(userId);
		const company = await db.company.create({
			data: { name: "Owned reply generation customer", ownerId: userId },
		});
		companyId = company.id;
		await db.emailThread.update({
			where: { id: threadId },
			data: { companyId },
		});
		const incomingEvent = await db.customerMailReplyEvent.findFirstOrThrow({
			where: { sourceSync: { messageId: fresh.messageId } },
		});
		const generation = new CustomerMailReplyTaskGenerationService(db);
		const generated = await Promise.all([
			generation.generate(ruleId, incomingEvent.sourceSyncId, userId),
			generation.generate(ruleId, incomingEvent.sourceSyncId, userId),
		]);
		expect(generated.filter((result) => result.created)).toHaveLength(1);
		expect(
			generated.filter(
				(result) => !result.created && result.reason === "EXISTING_RECEIPT",
			),
		).toHaveLength(1);
		const generatedTask = await db.customerMailReplyTask.findFirstOrThrow({
			where: { ruleId, inboundSyncKey: incomingEvent.sourceSyncId },
		});
		expect(generatedTask.dueAt.toISOString()).toBe("2026-10-05T14:03:04.000Z");
		expect(generatedTask.reminderAt.toISOString()).toBe(
			"2026-10-05T13:33:04.000Z",
		);
		expect(generatedTask.sourceMessageId).toBe(fresh.messageId);
		expect(
			await db.accessAudit.count({
				where: { actorId: userId, action: "customer_mail_reply_task.generate" },
			}),
		).toBe(1);
		const completion = new CustomerMailReplyTaskCompletionService(db);
		const reconcile = new CustomerMailReplyTaskReconcileService(db);
		const taskList = new CustomerMailReplyTasksService(db);
		expect(
			(
				await taskList.reminders(
					userId,
					new Date(generatedTask.reminderAt.getTime() - 1),
				)
			).total,
		).toBe(0);
		const dueReminder = await taskList.reminders(
			userId,
			generatedTask.reminderAt,
		);
		expect(dueReminder.total).toBe(1);
		expect(dueReminder.rows[0]?.id).toBe(generatedTask.id);
		expect(dueReminder.checkedAt).toEqual(generatedTask.reminderAt);
		const listed = await taskList.list(userId, {
			status: "PENDING",
			page: 1,
			pageSize: 1,
			q: "Owned reply generation",
		});
		expect(listed.total).toBe(1);
		expect(listed.rows[0]?.id).toBe(generatedTask.id);
		expect(listed.rows[0]?.sourceMessageId).toBe(fresh.messageId);
		expect(listed.rows[0]?.createdAt.toISOString()).toBe(
			generatedTask.createdAt.toISOString(),
		);
		expect(listed.executor).toEqual({
			id: userId,
			name: "Owned reply model user",
		});
		expect("email" in listed.executor).toBe(false);
		expect(dueReminder.executor).toEqual(listed.executor);
		expect(
			(await taskList.list(userId, { status: "PENDING", page: 2, pageSize: 1 }))
				.rows,
		).toHaveLength(0);
		expect(
			(await taskList.list(userId, { q: "owned unmatched query" })).total,
		).toBe(0);
		expect(await reconcile.reconcile(generatedTask.id)).toEqual({
			canceled: false,
		});
		await db.user.update({ where: { id: userId }, data: { disabledAt: now } });
		await expect(taskList.list(userId, {})).rejects.toThrow();
		expect(await reconcile.reconcile(generatedTask.id)).toEqual({
			canceled: true,
			reason: "MEMBER_OR_PERMISSION_UNAVAILABLE",
		});
		expect(await reconcile.reconcile(generatedTask.id)).toEqual({
			canceled: false,
		});
		expect(
			await db.accessAudit.count({
				where: {
					targetId: generatedTask.id,
					action: "customer_mail_reply_task.cancel",
				},
			}),
		).toBe(1);
		await db.user.update({ where: { id: userId }, data: { disabledAt: null } });
		await db.customerMailReplyTask.update({
			where: { id: generatedTask.id },
			data: { status: "PENDING" },
		});
		await db.emailMessage.update({
			where: { id: fresh.messageId },
			data: { deletedAt: now },
		});
		expect((await taskList.list(userId, {})).total).toBe(0);
		expect(
			(await taskList.reminders(userId, generatedTask.reminderAt)).total,
		).toBe(0);
		expect(await reconcile.reconcile(generatedTask.id)).toEqual({
			canceled: true,
			reason: "SOURCE_UNAVAILABLE",
		});
		expect(await reconcile.reconcile(generatedTask.id)).toEqual({
			canceled: false,
		});
		await db.emailMessage.update({
			where: { id: fresh.messageId },
			data: { deletedAt: null },
		});
		await db.customerMailReplyTask.update({
			where: { id: generatedTask.id },
			data: { status: "PENDING" },
		});
		const sourceThread = await db.emailMessage.findUniqueOrThrow({
			where: { id: fresh.messageId },
			select: { threadId: true },
		});
		await db.emailThread.update({
			where: { id: sourceThread.threadId },
			data: { companyId: null },
		});
		expect((await taskList.list(userId, {})).total).toBe(0);
		expect(await reconcile.reconcile(generatedTask.id)).toEqual({
			canceled: true,
			reason: "CUSTOMER_LINK_CHANGED",
		});
		await db.emailThread.update({
			where: { id: sourceThread.threadId },
			data: { companyId },
		});
		expect((await taskList.list(userId, { status: "PENDING" })).total).toBe(0);
		await db.customerMailReplyTask.update({
			where: { id: generatedTask.id },
			data: { status: "PENDING" },
		});
		expect((await taskList.list(userId, { status: "PENDING" })).total).toBe(1);
		expect((await taskList.list(userId, {})).rows[0]?.sourceThreadId).toBe(
			sourceThread.threadId,
		);
		const sharedOwnerId = `owned-shared-owner-${token}`;
		await db.user.create({
			data: {
				id: sharedOwnerId,
				name: "Owned shared mailbox owner",
				email: `shared-${token}@example.test`,
			},
		});
		await ensureWorkspaceMembership(sharedOwnerId);
		const sharedAccount = await db.mailboxAccount.create({
			data: {
				userId: sharedOwnerId,
				provider: "IMAP",
				email: `shared-${token}@example.test`,
				smtpHost: "smtp.example.invalid",
				encryptedPassword: "owned-placeholder-never-used",
				legacyDefault: false,
			},
		});
		const sharedGrant = await db.mailboxAccountGrant.create({
			data: {
				mailboxAccountId: sharedAccount.id,
				recipientId: userId,
				canRead: true,
				canSend: true,
				canDownload: false,
			},
		});
		const sharedMessage = await db.emailMessage.create({
			data: {
				threadId: sourceThread.threadId,
				rfcMessageId: `<shared-event-${token}@example.test>`,
				direction: "INBOUND",
				fromEmail: "owned-shared-sender@example.test",
				recipients: [],
				sentAt: generatedTask.receivedAt,
				syncs: {
					create: {
						userId: sharedOwnerId,
						mailboxAccountId: sharedAccount.id,
						source: "imap",
						inbox: true,
						customerReplyEvent: {
							create: { receivedAt: generatedTask.receivedAt },
						},
					},
				},
			},
			include: { syncs: { include: { customerReplyEvent: true } } },
		});
		const sharedSync = sharedMessage.syncs[0];
		if (!sharedSync) throw Error("Owned shared copy missing");
		await db.emailMessage.update({
			where: { id: sharedMessage.id },
			data: { autoResponse: true },
		});
		await db.customerMailReplyTaskRule.update({
			where: { id: ruleId },
			data: { filterAutoReplies: true },
		});
		expect(await generation.generate(ruleId, sharedSync.id, userId)).toEqual({
			created: false,
			reason: "AUTO_REPLY_FILTERED",
		});
		expect(
			await db.customerMailReplyTask.count({
				where: { sourceSyncId: sharedSync.id },
			}),
		).toBe(0);
		await db.customerMailReplyTaskRule.update({
			where: { id: ruleId },
			data: { filterAutoReplies: false },
		});
		if (!sharedSync?.customerReplyEvent)
			throw Error("Owned shared event missing");
		const sharedConsumer = new CustomerMailReplyTaskEventsService(
			db,
			generation,
		);
		expect(
			(await sharedConsumer.process(sharedSync.customerReplyEvent.id)).created,
		).toBe(1);
		const sharedTask = await db.customerMailReplyTask.findFirstOrThrow({
			where: { sourceSyncId: sharedSync.id },
		});
		expect(sharedTask.executorId).toBe(userId);
		expect(sharedTask.sourceMailboxOwnerId).toBe(sharedOwnerId);
		expect(sharedTask.sourceMailboxId).toBe(sharedAccount.id);
		expect(sharedTask.sourceMessageId).toBe(sharedMessage.id);
		expect(
			(await sharedConsumer.process(sharedSync.customerReplyEvent.id))
				.processed,
		).toBe(false);
		await db.mailboxAccountGrant.update({
			where: { id: sharedGrant.id },
			data: { canSend: false },
		});
		expect(await reconcile.reconcile(sharedTask.id)).toEqual({
			canceled: true,
			reason: "SOURCE_MAIL_OR_REPLY_PERMISSION_UNAVAILABLE",
		});
		await db.customerMailReplyTask.delete({ where: { id: sharedTask.id } });
		expect(
			(await generation.generate(ruleId, sharedSync.id, userId)).created,
		).toBe(false);
		await db.emailMessage.delete({ where: { id: sharedMessage.id } });
		await db.mailboxAccountGrant.update({
			where: { id: sharedGrant.id },
			data: { canSend: true },
		});
		await db.emailMessageSync.update({
			where: { id: incomingEvent.sourceSyncId },
			data: { userId: sharedOwnerId, mailboxAccountId: sharedAccount.id },
		});
		await db.customerMailReplyTask.update({
			where: { id: generatedTask.id },
			data: {
				sourceMailboxId: sharedAccount.id,
				sourceMailboxOwnerId: sharedOwnerId,
			},
		});
		expect((await taskList.list(userId, { status: "PENDING" })).total).toBe(1);
		expect(await reconcile.reconcile(generatedTask.id)).toEqual({
			canceled: false,
		});
		await db.mailboxAccountGrant.update({
			where: { id: sharedGrant.id },
			data: { canSend: false, version: { increment: 1 } },
		});
		expect((await taskList.list(userId, {})).total).toBe(0);
		expect(
			(await taskList.reminders(userId, generatedTask.reminderAt)).total,
		).toBe(0);
		expect(await reconcile.reconcile(generatedTask.id)).toEqual({
			canceled: true,
			reason: "SOURCE_MAIL_OR_REPLY_PERMISSION_UNAVAILABLE",
		});
		await db.mailboxAccountGrant.update({
			where: { id: sharedGrant.id },
			data: { canSend: true, version: { increment: 1 } },
		});
		expect((await taskList.list(userId, { status: "PENDING" })).total).toBe(0);
		await db.emailMessageSync.update({
			where: { id: incomingEvent.sourceSyncId },
			data: { userId, mailboxAccountId: null },
		});
		await db.customerMailReplyTask.update({
			where: { id: generatedTask.id },
			data: {
				status: "PENDING",
				sourceMailboxId: null,
				sourceMailboxOwnerId: userId,
			},
		});
		await db.user.delete({ where: { id: sharedOwnerId } });
		const replySnapshot = {
			composeMode: "REPLY",
			automaticReply: false,
			originMessageId: fresh.messageId,
			senderOwnerId: userId,
			senderAccountId: null,
			to: [{ email: "owned-sender@example.test" }],
		};
		const attempt = await db.emailSendAttempt.create({
			data: {
				id: `owned-reply-attempt-${token}`,
				userId,
				messageId: `owned-reply-rfc-${token}`,
				outcome: "UNKNOWN",
				snapshot: replySnapshot,
				accepted: ["owned-sender@example.test"],
				finishedAt: now,
			},
		});
		expect(await completion.complete(attempt.id)).toEqual({ completed: 0 });
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: { outcome: "ACCEPTED", accepted: ["unrelated@example.test"] },
		});
		expect(await completion.complete(attempt.id)).toEqual({ completed: 0 });
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: {
				accepted: ["owned-sender@example.test"],
				snapshot: { ...replySnapshot, composeMode: "FORWARD" },
			},
		});
		expect(await completion.complete(attempt.id)).toEqual({ completed: 0 });
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: { snapshot: { ...replySnapshot, automaticReply: true } },
		});
		expect(await completion.complete(attempt.id)).toEqual({ completed: 0 });
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: { outcome: "PARTIAL", snapshot: replySnapshot },
		});
		await db.emailMessage.update({
			where: { id: fresh.messageId },
			data: { replyTo: [{ email: "invalid-owned-address" }] },
		});
		expect(await completion.complete(attempt.id)).toEqual({ completed: 0 });
		expect(
			(
				await db.customerMailReplyTask.findUniqueOrThrow({
					where: { id: generatedTask.id },
				})
			).status,
		).toBe("PENDING");
		await db.emailMessage.update({
			where: { id: fresh.messageId },
			data: { replyTo: [{ email: "owned-reply-target@example.test" }] },
		});
		expect(await completion.complete(attempt.id)).toEqual({ completed: 0 });
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: {
				snapshot: {
					...replySnapshot,
					to: [{ email: "OWNED-REPLY-TARGET@example.test" }],
				},
				accepted: ["owned-reply-target@example.test"],
			},
		});
		expect((await completion.reconcilePage()).completed).toBe(1);
		expect(await completion.complete(attempt.id)).toEqual({ completed: 0 });
		const completedTask = await db.customerMailReplyTask.findUniqueOrThrow({
			where: { id: generatedTask.id },
		});
		expect(completedTask.status).toBe("COMPLETED");
		expect(completedTask.completionAttemptId).toBe(attempt.id);
		expect(completedTask.completedAt?.toISOString()).toBe(now.toISOString());
		expect(
			await db.accessAudit.count({
				where: { actorId: userId, action: "customer_mail_reply_task.complete" },
			}),
		).toBe(1);
		await db.customerMailReplyTask.delete({ where: { id: generatedTask.id } });
		const consumers = [
			new CustomerMailReplyTaskEventsService(db, generation),
			new CustomerMailReplyTaskEventsService(db, generation),
		];
		const consumed = await Promise.all(
			consumers.map((consumer) => consumer.process(incomingEvent.id)),
		);
		expect(consumed.filter((result) => result.processed)).toHaveLength(1);
		expect(consumed.reduce((total, result) => total + result.created, 0)).toBe(
			1,
		);
		expect(
			await db.customerMailReplyTask.count({
				where: { ruleId, inboundSyncKey: incomingEvent.sourceSyncId },
			}),
		).toBe(1);
		const processed = await db.customerMailReplyEvent.findUniqueOrThrow({
			where: { id: incomingEvent.id },
		});
		expect(processed.processedAt).not.toBeNull();
		expect(processed.leaseId).toBeNull();
		expect(await consumers[0]?.process(incomingEvent.id)).toEqual({
			processed: false,
			created: 0,
		});
		await db.customerMailReplyTask.deleteMany({
			where: { ruleId, inboundSyncKey: incomingEvent.sourceSyncId },
		});
		await db.customerMailReplyEvent.update({
			where: { id: incomingEvent.id },
			data: { processedAt: null },
		});
		const failing = new CustomerMailReplyTaskEventsService(db, {
			generate: async () => {
				throw Error("Owned transient failure");
			},
		} as never);
		expect(await failing.process(incomingEvent.id)).toEqual({
			processed: false,
			created: 0,
		});
		const deferred = await db.customerMailReplyEvent.findUniqueOrThrow({
			where: { id: incomingEvent.id },
		});
		expect(deferred.processedAt).toBeNull();
		expect(deferred.retryAt).not.toBeNull();
		expect(deferred.leaseId).toBeNull();
		await db.customerMailReplyEvent.update({
			where: { id: incomingEvent.id },
			data: {
				retryAt: new Date(0),
				leaseId: "owned-expired-lease",
				leaseUntil: new Date(0),
			},
		});
		const scanner = new CustomerMailReplyTaskRunnerService(
			db,
			new CustomerMailReplyTaskEventsService(db, generation),
		);
		await scanner.tick();
		await scanner.onApplicationShutdown();
		const recovered = await db.customerMailReplyEvent.findUniqueOrThrow({
			where: { id: incomingEvent.id },
		});
		expect(recovered.processedAt).not.toBeNull();
		expect(recovered.leaseId).toBeNull();
		expect(recovered.retryAt).toBeNull();
		expect(
			await db.customerMailReplyTask.count({
				where: { ruleId, inboundSyncKey: incomingEvent.sourceSyncId },
			}),
		).toBe(1);
		await db.customerMailReplyTask.deleteMany({
			where: { ruleId, inboundSyncKey: incomingEvent.sourceSyncId },
		});
		await db.company.update({
			where: { id: companyId },
			data: { poolState: "PUBLIC", ownerId: null, poolEnteredAt: now },
		});
		expect(
			await generation.generate(ruleId, incomingEvent.sourceSyncId, userId),
		).toEqual({ created: false, reason: "CUSTOMER_SCOPE_OR_TARGET_CHANGED" });
		await db.company.update({
			where: { id: companyId },
			data: { poolState: "PRIVATE", ownerId: userId, poolEnteredAt: null },
		});
		const unknownEvent = await db.customerMailReplyEvent.findFirstOrThrow({
			where: { receivedAt: null },
		});
		expect(
			await generation.generate(ruleId, unknownEvent.sourceSyncId, userId),
		).toEqual({ created: false, reason: "RECEIVED_TIME_UNKNOWN" });
		const source = {
			messageId: fresh.messageId,
			mailboxAccountId: null,
			ownerId: userId,
		};
		expect(
			(await customerMailReplyTaskAuthorizedScope(db, saved, userId, source))
				.allowed,
		).toBe(true);
		expect(
			await customerMailReplyTaskAuthorizedScope(db, saved, userId, {
				...source,
				messageId: `missing-${token}`,
			}),
		).toEqual({
			allowed: false,
			reason: "SOURCE_MAIL_OR_REPLY_PERMISSION_UNAVAILABLE",
		});
		expect(
			await customerMailReplyTaskAuthorizedScope(
				db,
				{ ...saved, memberIds: [] },
				userId,
				source,
			),
		).toEqual({ allowed: false, reason: "EXECUTOR_MEMBER_UNAVAILABLE" });
		expect(
			await customerMailReplyTaskAuthorizedScope(
				db,
				{ ...saved, target: { mode: "invalid" } },
				userId,
				source,
			),
		).toEqual({ allowed: false, reason: "RULE_TARGET_INVALID" });
		expect(
			(
				await db.customerMailReplyTask.findUniqueOrThrow({
					where: { id: retained.id },
				})
			).status,
		).toBe("CANCELED");
		await expect(service.save(userId, raw)).rejects.toMatchObject({
			status: 409,
		});
		await db.customerMailReplyTask.update({
			where: { id: retained.id },
			data: { status: "PENDING" },
		});
		const renamed = await service.save(userId, {
			...raw,
			version: 2,
			name: "Owned renamed reply rule",
		});
		expect(renamed.version).toBe(3);
		expect(
			(
				await db.customerMailReplyTask.findUniqueOrThrow({
					where: { id: retained.id },
				})
			).status,
		).toBe("PENDING");
		await db.user.update({ where: { id: userId }, data: { disabledAt: now } });
		expect(
			await customerMailReplyTaskAuthorizedScope(db, saved, userId, source),
		).toEqual({ allowed: false, reason: "MEMBER_OR_PERMISSION_UNAVAILABLE" });
		await expect(
			service.save(userId, { ...raw, version: 3 }),
		).rejects.toMatchObject({ status: 403 });
		expect(
			(
				await db.customerMailReplyTaskRule.findUniqueOrThrow({
					where: { id: ruleId },
				})
			).version,
		).toBe(3);
		await db.user.update({ where: { id: userId }, data: { disabledAt: null } });
		const deleted = await service.delete(userId, { id: ruleId, version: 3 });
		expect(deleted).toEqual({ deleted: true, canceledTasks: 1 });
		expect(
			(await service.list(userId, { q: "", page: 1, pageSize: 50 })).total,
		).toBe(0);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: userId,
					action: { startsWith: "customer_mail_reply_task_rule." },
				},
			}),
		).toBe(3);
	} finally {
		if (ruleId) {
			await db.customerMailReplyTask.deleteMany({ where: { ruleId } });
			await db.customerMailReplyTaskRule.delete({ where: { id: ruleId } });
		}
		if (threadId) await db.emailThread.delete({ where: { id: threadId } });
		if (companyId) await db.company.delete({ where: { id: companyId } });
		await db.accessAudit.deleteMany({ where: { actorId: userId } });
		await db.user.deleteMany({ where: { id: userId } });
		await db.$disconnect();
	}
});
