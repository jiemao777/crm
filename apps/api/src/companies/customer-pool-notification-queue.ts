import { createHash } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { recordActionAllowed } from "@crm/db/access-runtime";
import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { customerPoolNotificationCandidates } from "./customer-pool-notification-candidates";
import { customerPoolEmailNotificationsEnabled } from "./customer-pool-notification-preference";

export class CustomerPoolNotificationConcurrencyException extends ConflictException {
	constructor() {
		super("公海提醒任务并发冲突，请重试");
	}
}

export async function customerPoolNotificationTransaction<T>(
	db: Db,
	operation: (tx: Db) => Promise<T>,
): Promise<T> {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			return await db.$transaction((tx) => operation(tx as Db), {
				isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
			});
		} catch (error) {
			if (
				!(error instanceof Prisma.PrismaClientKnownRequestError) ||
				!["P2002", "P2034"].includes(error.code)
			)
				throw error;
			if (attempt === 2)
				throw new CustomerPoolNotificationConcurrencyException();
		}
	}
	throw new CustomerPoolNotificationConcurrencyException();
}

export async function enqueueCustomerPoolNotifications(
	db: Db,
	ruleId: string,
	now: Date,
	limit = 100,
	afterId?: string,
) {
	return customerPoolNotificationTransaction(db, async (tx) => {
		const page = await customerPoolNotificationCandidates(
			tx,
			ruleId,
			now,
			limit,
			afterId,
		);
		const created: string[] = [];
		for (const candidate of page.candidates) {
			if (
				!(await customerPoolEmailNotificationsEnabled(
					tx,
					candidate.recipientId,
				))
			)
				continue;
			if (
				!(await recordActionAllowed(
					tx,
					candidate.recipientId,
					"company",
					candidate.companyId,
					"read",
				))
			)
				continue;
			const identity = createHash("sha256")
				.update(
					JSON.stringify({
						ruleId,
						ruleVersion: candidate.ruleVersion,
						settingsVersion: candidate.settingsVersion,
						companyId: candidate.companyId,
						poolVersion: candidate.poolVersion,
						recipientId: candidate.recipientId,
					}),
				)
				.digest("hex");
			if (
				await tx.customerPoolNotification.findFirst({
					where: {
						identity,
						status: { in: ["PENDING", "SENDING", "SENT", "UNKNOWN", "FAILED"] },
					},
					select: { id: true },
				})
			)
				continue;
			const notification = await tx.customerPoolNotification.create({
				data: { ...candidate, ruleId, identity },
			});
			created.push(notification.id);
			await tx.accessAudit.create({
				data: {
					actorId: candidate.recipientId,
					action: "customer.pool.notification.enqueue",
					targetId: notification.id,
					after: {
						companyId: candidate.companyId,
						ruleId,
						ruleVersion: candidate.ruleVersion,
						poolVersion: candidate.poolVersion,
					},
				},
			});
		}
		return { created, nextCursor: page.nextCursor };
	});
}

export async function reconcileCustomerPoolNotification(
	db: Db,
	id: string,
	now: Date,
) {
	return customerPoolNotificationTransaction(db, async (tx) => {
		const task = await tx.customerPoolNotification.findUnique({
			where: { id },
		});
		if (!task || !["PENDING", "SENT", "FAILED"].includes(task.status))
			return { cancelled: false };
		const page = await customerPoolNotificationCandidates(
			tx,
			task.ruleId,
			now,
			1,
			undefined,
			task.companyId,
		).catch((error: unknown) => {
			if (
				error instanceof ConflictException ||
				error instanceof ForbiddenException ||
				error instanceof NotFoundException
			)
				return { candidates: [], nextCursor: null };
			throw error;
		});
		const candidate = page.candidates[0];
		if (
			candidate &&
			candidate.companyId === task.companyId &&
			candidate.poolVersion === task.poolVersion &&
			candidate.ruleVersion === task.ruleVersion &&
			candidate.settingsVersion === task.settingsVersion &&
			candidate.recipientId === task.recipientId &&
			(await recordActionAllowed(
				tx,
				task.recipientId,
				"company",
				task.companyId,
				"read",
			))
		)
			return { cancelled: false };
		const updated = await tx.customerPoolNotification.updateMany({
			where: { id, version: task.version, status: task.status },
			data: { status: "CANCELLED", version: { increment: 1 } },
		});
		if (updated.count !== 1) throw new ConflictException("公海提醒任务已变化");
		await tx.accessAudit.create({
			data: {
				actorId: task.recipientId,
				action: "customer.pool.notification.cancel",
				targetId: id,
				before: { status: task.status },
				after: { status: "CANCELLED" },
			},
		});
		return { cancelled: true };
	});
}
