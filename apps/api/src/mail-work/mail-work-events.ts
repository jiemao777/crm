import { type Db, Prisma } from "@crm/db";
import { ownMailMessages, readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import { isAutomatedAddress } from "../google/participants";
import { mailReadingCustomerActions } from "../mail/mail-reading-customer";
import { replyQueueMessages } from "./reply-queue";

type InboxDelivery = {
	ownerId: string;
	mailboxAddress: string;
	receivedAt: Date;
	start: Date;
};
const autoEnrollment = {
	where: { kind: "AUTO_CUSTOMER_ENROLLED" },
	take: 1,
	select: { id: true },
} as const;

export async function mailInboundEvent(
	db: Db,
	messageId: string,
	delivery?: InboxDelivery,
) {
	const message = await db.emailMessage.findUnique({
		where: { id: messageId },
		select: {
			id: true,
			threadId: true,
			direction: true,
			sentAt: true,
			createdAt: true,
			autoResponse: true,
			fromEmail: true,
			recipients: true,
			thread: {
				select: {
					companyId: true,
					contactId: true,
					messageCount: true,
					work: { select: { events: autoEnrollment } },
				},
			},
		},
	});
	if (!message || message.direction !== "INBOUND" || message.autoResponse)
		return;
	const sender = message.fromEmail.trim().toLowerCase();
	let enroll = false;
	if (
		delivery &&
		(!message.thread.work || message.thread.work.events.length) &&
		message.createdAt >= delivery.start &&
		!isAutomatedAddress(sender)
	) {
		const thread = message.thread;
		let singleInboundSender = false;
		if ((thread.companyId || thread.contactId) && thread.messageCount > 1) {
			const otherSender = await db.emailMessage.findFirst({
				where: {
					threadId: message.threadId,
					direction: "INBOUND",
					autoResponse: false,
					...ownMailMessages(delivery.ownerId),
					NOT: { fromEmail: { equals: sender, mode: "insensitive" } },
				},
				select: { id: true },
			});
			singleInboundSender = !otherSender;
		}
		try {
			const actions = await mailReadingCustomerActions(
				db,
				delivery.ownerId,
				thread,
				[message],
				new Set([delivery.mailboxAddress.trim().toLowerCase()]),
				false,
				singleInboundSender,
			);
			enroll = Boolean(actions[message.id]?.[sender]);
		} catch (error) {
			if (!(error instanceof ForbiddenException)) throw error;
		}
	}
	const at = new Date(
		Math.min(
			(delivery?.receivedAt ?? message.sentAt).getTime(),
			message.createdAt.getTime(),
		),
	);
	const acceptedBeforeEnrollment = await db.$transaction(async (tx) => {
		await lockMailWork(tx, message.threadId);
		const work = await tx.mailWork.findUnique({
			where: { threadId: message.threadId },
			include: { events: autoEnrollment },
		});
		if (!work && delivery && enroll) {
			const visible = await tx.emailMessage.count({
				where: {
					id: message.id,
					...replyQueueMessages(delivery.ownerId),
					syncs: {
						some: {
							userId: delivery.ownerId,
							inbox: true,
							direction: "INBOUND",
							providerDeletedAt: null,
							user: {
								disabledAt: null,
								members: { some: { organizationId: WORKSPACE_ID } },
							},
							customerReplyEvent: { receivedAt: { gte: delivery.start } },
						},
					},
				},
			});
			if (!visible) return;
			await tx.mailWork.create({
				data: {
					threadId: message.threadId,
					ownerId: delivery.ownerId,
					status: "NEEDS_REPLY",
					manualAt: at,
					lastInboundAt: at,
					lastInboundId: message.id,
					events: {
						create: {
							id: `inbound:${message.id}`,
							kind: "AUTO_CUSTOMER_ENROLLED",
							messageId: message.id,
						},
					},
				},
			});
			const receipts = await tx.emailSendAttempt.findMany({
				where: {
					userId: delivery.ownerId,
					startedAt: { gte: at },
					outcome: "ACCEPTED",
					snapshot: { path: ["threadId"], equals: message.threadId },
				},
				select: { id: true },
			});
			if (receipts.length)
				await tx.emailSendAttempt.updateMany({
					where: { id: { in: receipts.map((receipt) => receipt.id) } },
					data: { workProcessedVersion: null },
				});
			return receipts;
		}
		if (work?.events.length && !enroll) return;
		if (
			!work?.ownerId ||
			!(await tx.emailMessage.count({
				where: { id: message.id, ...readableMailMessages(work.ownerId) },
			}))
		)
			return;
		if (
			await tx.mailWorkEvent.findUnique({
				where: { id: `inbound:${message.id}` },
			})
		)
			return;
		const waiting = work.waitingAttemptId
			? await tx.emailSendAttempt.findUnique({
					where: { id: work.waitingAttemptId },
					select: { startedAt: true },
				})
			: null;
		const newer =
			at >= work.manualAt &&
			(!waiting || at > waiting.startedAt) &&
			(!work.lastInboundAt ||
				at > work.lastInboundAt ||
				(at.getTime() === work.lastInboundAt.getTime() &&
					message.id > (work.lastInboundId ?? "")));
		await tx.mailWorkEvent.create({
			data: {
				id: `inbound:${message.id}`,
				threadId: work.threadId,
				kind: newer ? "NEW_CUSTOMER_MESSAGE" : "HISTORICAL_IGNORED",
				messageId: message.id,
			},
		});
		if (newer)
			await tx.mailWork.update({
				where: { threadId: work.threadId },
				data: {
					status: "NEEDS_REPLY",
					lastInboundAt: at,
					lastInboundId: message.id,
					waitingAttemptId: null,
					snoozedUntil: null,
					version: { increment: 1 },
				},
			});
	});
	for (const receipt of acceptedBeforeEnrollment ?? [])
		await mailReceiptWorkEvent(db, receipt.id);
}
export async function mailAcceptedEvent(db: Db, attemptId: string) {
	const attempt = await db.emailSendAttempt.findUnique({
		where: { id: attemptId },
	});
	if (!attempt || attempt.outcome !== "ACCEPTED") return;
	const snapshot =
		attempt.snapshot &&
		typeof attempt.snapshot === "object" &&
		!Array.isArray(attempt.snapshot)
			? attempt.snapshot
			: null;
	if (!snapshot || snapshot.automaticReply === true) return;
	const explicitlyPending =
		snapshot.markPending === true &&
		(!snapshot.senderOwnerId || snapshot.senderOwnerId === attempt.userId);
	const threadId = explicitlyPending
		? attempt.archivedThreadId
		: snapshot.composeMode !== "FORWARD" &&
				typeof snapshot.threadId === "string"
			? snapshot.threadId
			: null;
	if (!threadId) return;
	await db.$transaction(async (tx) => {
		await lockMailWork(tx, threadId);
		await tx.$queryRaw(
			Prisma.sql`SELECT "id" FROM "emailSendAttempt" WHERE "id" = ${attemptId} FOR SHARE`,
		);
		const current = await tx.emailSendAttempt.findUnique({
			where: { id: attemptId },
		});
		if (
			!current ||
			current.outcome !== "ACCEPTED" ||
			current.version !== attempt.version
		)
			return;
		const work = await tx.mailWork.findUnique({ where: { threadId } });
		if (explicitlyPending) {
			if (
				work &&
				(work.ownerId !== attempt.userId || work.manualAt > attempt.startedAt)
			)
				return;
			const message = await tx.emailMessage.findFirst({
				where: {
					threadId,
					rfcMessageId: attempt.messageId,
					...ownMailMessages(attempt.userId),
				},
				select: { id: true },
			});
			if (!message) return;
			const created = await tx.mailWorkEvent.findUnique({
				where: { id: `compose-pending:${attempt.id}` },
			});
			if (created) return;
			const data = {
				ownerId: attempt.userId,
				status: "NEEDS_REPLY" as const,
				manualAt: new Date(),
				snoozedUntil: null,
				followUpAt: null,
				waitingAttemptId: null,
			};
			if (work)
				await tx.mailWork.update({
					where: { threadId },
					data: { ...data, version: { increment: 1 } },
				});
			else await tx.mailWork.create({ data: { threadId, ...data } });
			await tx.mailWorkEvent.create({
				data: {
					id: `compose-pending:${attempt.id}`,
					threadId,
					actorId: attempt.userId,
					messageId: message.id,
					kind: "MANUAL_NEEDS_REPLY",
				},
			});
			return;
		}
		if (
			!work?.ownerId ||
			work.manualAt > attempt.startedAt ||
			(await tx.mailWorkEvent.findUnique({
				where: { id: `accepted:${attempt.id}:${attempt.version}` },
			}))
		)
			return;
		if (work.waitingAttemptId && work.waitingAttemptId !== attempt.id) {
			const previous = await tx.emailSendAttempt.findUnique({
				where: { id: work.waitingAttemptId },
				select: { startedAt: true, id: true },
			});
			if (
				previous &&
				(previous.startedAt > attempt.startedAt ||
					(previous.startedAt.getTime() === attempt.startedAt.getTime() &&
						previous.id > attempt.id))
			)
				return;
		}
		const latest = await tx.emailMessage.findFirst({
			where: {
				threadId,
				direction: "INBOUND",
				autoResponse: false,
				...(work.lastInboundId ? { id: work.lastInboundId } : {}),
				...readableMailMessages(work.ownerId),
			},
			orderBy: [{ sentAt: "desc" }, { id: "desc" }],
			select: {
				id: true,
				sentAt: true,
				createdAt: true,
				fromEmail: true,
				replyTo: true,
				websiteInquiry: { select: { messageId: true } },
			},
		});
		if (
			!latest ||
			latest.websiteInquiry ||
			!(await tx.emailMessage.count({
				where: { id: latest.id, ...readableMailMessages(attempt.userId) },
			}))
		)
			return;
		const customers = new Set([
			latest.fromEmail.toLowerCase(),
			...addresses(latest.replyTo),
		]);
		const sentToCustomer = [
			...addresses(snapshot.to),
			...addresses(snapshot.cc),
		].some((email) => customers.has(email));
		const raced =
			(work.lastInboundAt?.getTime() ??
				Math.min(latest.sentAt.getTime(), latest.createdAt.getTime())) >
			attempt.startedAt.getTime();
		await tx.mailWorkEvent.create({
			data: {
				id: `accepted:${attempt.id}:${attempt.version}`,
				threadId,
				actorId: attempt.userId,
				messageId: latest.id,
				kind: !sentToCustomer
					? "NON_CUSTOMER_SEND_IGNORED"
					: raced
						? "NEWER_INBOUND_PRESERVED"
						: attempt.resolution === "OWNER_CONFIRMED_ACCEPTED"
							? "CUSTOMER_REPLY_OWNER_CONFIRMED"
							: "CUSTOMER_REPLY_ACCEPTED",
			},
		});
		if (sentToCustomer && !raced)
			await tx.mailWork.update({
				where: { threadId },
				data: {
					status: "WAITING",
					waitingAttemptId: attempt.id,
					snoozedUntil: null,
					version: { increment: 1 },
				},
			});
	});
}
export async function mailUncertainEvent(db: Db, attemptId: string) {
	const attempt = await db.emailSendAttempt.findUnique({
		where: { id: attemptId },
	});
	if (!attempt || attempt.outcome === "ACCEPTED") return;
	const snapshot =
		attempt.snapshot &&
		typeof attempt.snapshot === "object" &&
		!Array.isArray(attempt.snapshot)
			? attempt.snapshot
			: null;
	if (!snapshot || typeof snapshot.threadId !== "string") return;
	const threadId = snapshot.threadId;
	await db.$transaction(async (tx) => {
		await lockMailWork(tx, threadId);
		await tx.$queryRaw(
			Prisma.sql`SELECT "id" FROM "emailSendAttempt" WHERE "id" = ${attemptId} FOR SHARE`,
		);
		const current = await tx.emailSendAttempt.findUnique({
			where: { id: attemptId },
		});
		if (
			!current ||
			current.outcome === "ACCEPTED" ||
			current.version !== attempt.version
		)
			return;
		const work = await tx.mailWork.findUnique({ where: { threadId } });
		if (
			!work ||
			work.waitingAttemptId !== attemptId ||
			work.status !== "WAITING"
		)
			return;
		await tx.mailWork.update({
			where: { threadId },
			data: {
				status: "NEEDS_REPLY",
				waitingAttemptId: null,
				version: { increment: 1 },
			},
		});
		await tx.mailWorkEvent.create({
			data: {
				id: `uncertain:${attemptId}:${attempt.version}`,
				threadId,
				kind: "SUBMISSION_RESULT_CHANGED",
			},
		});
	});
}
export async function mailReceiptWorkEvent(db: Db, attemptId: string) {
	const attempt = await db.emailSendAttempt.findUnique({
		where: { id: attemptId },
		select: { id: true, version: true, outcome: true },
	});
	if (!attempt || attempt.outcome === "SUBMITTING") return;
	if (attempt.outcome === "ACCEPTED") await mailAcceptedEvent(db, attemptId);
	else await mailUncertainEvent(db, attemptId);
	await db.emailSendAttempt.updateMany({
		where: { id: attemptId, version: attempt.version },
		data: { workProcessedVersion: attempt.version },
	});
}
function pendingMailWorkReceipts(db: Db): Prisma.EmailSendAttemptWhereInput {
	return {
		outcome: { not: "SUBMITTING" },
		OR: [
			{ workProcessedVersion: null },
			{
				workProcessedVersion: {
					not: { equals: db.emailSendAttempt.fields.version },
				},
			},
		],
	};
}

export type MailWorkReceiptCursor = { id: string; startedAt: Date };

const receiptOrder = [{ startedAt: "asc" }, { id: "asc" }] as const;

export async function reconcileMailWorkReceipts(
	db: Db,
	after?: MailWorkReceiptCursor,
) {
	const pending = await db.emailSendAttempt.findMany({
		where: {
			AND: [
				pendingMailWorkReceipts(db),
				...(after ? [{
					OR: [
						{ startedAt: { gt: after.startedAt } },
						{ startedAt: after.startedAt, id: { gt: after.id } },
					],
				}] : []),
			],
		},
		select: { id: true, startedAt: true },
		orderBy: [...receiptOrder],
		take: 50,
	});
	let failed = 0;
	for (const attempt of pending) {
		try {
			await mailReceiptWorkEvent(db, attempt.id);
		} catch {
			failed++;
		}
	}
	return { next: pending.length === 50 ? pending.at(-1) : undefined, failed };
}

export async function reconcileThreadMailWorkReceipts(db: Db, threadId: string) {
	const pending = await db.emailSendAttempt.findMany({
		where: {
			AND: [
				pendingMailWorkReceipts(db),
				{
					OR: [
						{ archivedThreadId: threadId },
						{ snapshot: { path: ["threadId"], equals: threadId } },
					],
				},
			],
		},
		select: { id: true },
		orderBy: [...receiptOrder],
		take: 5,
	});
	for (const attempt of pending) await mailReceiptWorkEvent(db, attempt.id);
}
export async function lockMailWork(
	tx: Prisma.TransactionClient,
	threadId: string,
) {
	await tx.$queryRaw`SELECT "id" FROM "emailThread" WHERE "id" = ${threadId} FOR UPDATE`;
}
function addresses(value: unknown): string[] {
	return Array.isArray(value)
		? value.flatMap((item) =>
				item && typeof item === "object" && typeof item.email === "string"
					? [item.email.toLowerCase()]
					: [],
			)
		: [];
}
