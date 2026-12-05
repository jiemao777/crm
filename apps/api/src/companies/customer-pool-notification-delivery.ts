import { randomUUID } from "node:crypto";
import type { Db } from "@crm/db";
import { recordActionAllowed } from "@crm/db/access-runtime";
import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { MailSubmissionError } from "../zoho/mail-submission";
import { customerPoolNotificationCandidates } from "./customer-pool-notification-candidates";
import {
	customerPoolNotificationMailConfiguration,
	sendCustomerPoolNotificationMail,
} from "./customer-pool-notification-mail";
import { customerPoolEmailNotificationsEnabled } from "./customer-pool-notification-preference";
import { customerPoolNotificationTransaction } from "./customer-pool-notification-queue";

async function eligible(
	db: Db,
	task: {
		ruleId: string;
		companyId: string;
		recipientId: string;
		poolVersion: number;
		ruleVersion: number;
		settingsVersion: number;
	},
	now: Date,
) {
	if (!(await customerPoolEmailNotificationsEnabled(db, task.recipientId)))
		return false;
	const page = await customerPoolNotificationCandidates(
		db,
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
			return { candidates: [] };
		throw error;
	});
	const candidate = page.candidates[0];
	return (
		!!candidate &&
		candidate.poolVersion === task.poolVersion &&
		candidate.ruleVersion === task.ruleVersion &&
		candidate.settingsVersion === task.settingsVersion &&
		candidate.recipientId === task.recipientId &&
		(await recordActionAllowed(
			db,
			task.recipientId,
			"company",
			task.companyId,
			"read",
		))
	);
}

export async function deliverCustomerPoolNotification(
	db: Db,
	id: string,
	env: Record<string, string | undefined>,
	send: typeof sendCustomerPoolNotificationMail = sendCustomerPoolNotificationMail,
) {
	const configuration = customerPoolNotificationMailConfiguration(env);
	if (!configuration) return { status: "UNAVAILABLE" };
	const now = new Date();
	const leaseId = randomUUID();
	const claimed = await customerPoolNotificationTransaction(db, async (tx) => {
		const task = await tx.customerPoolNotification.findUnique({
			where: { id },
		});
		if (!task || task.status !== "PENDING") return null;
		if (!(await eligible(tx, task, now))) {
			const updated = await tx.customerPoolNotification.updateMany({
				where: { id, version: task.version, status: "PENDING" },
				data: { status: "CANCELLED", version: { increment: 1 } },
			});
			if (updated.count !== 1)
				throw new ConflictException("公海提醒任务已变化");
			await tx.accessAudit.create({
				data: {
					actorId: task.recipientId,
					action: "customer.pool.notification.cancel",
					targetId: id,
					before: { status: "PENDING" },
					after: { status: "CANCELLED" },
				},
			});
			return null;
		}
		const recipient = await tx.user.findUniqueOrThrow({
			where: { id: task.recipientId },
			select: { email: true },
		});
		const company = await tx.company.findUniqueOrThrow({
			where: { id: task.companyId },
			select: { name: true },
		});
		const updated = await tx.customerPoolNotification.updateMany({
			where: { id, version: task.version, status: "PENDING" },
			data: {
				status: "SENDING",
				sendLeaseId: leaseId,
				sendLeaseUntil: new Date(now.getTime() + 120_000),
				senderEmail: configuration.from,
				recipientEmail: recipient.email,
				companyName: company.name,
				messageDate: now,
				version: { increment: 1 },
			},
		});
		if (updated.count !== 1) return null;
		await tx.accessAudit.create({
			data: {
				actorId: task.recipientId,
				action: "customer.pool.notification.submit",
				targetId: id,
				after: { companyId: task.companyId, status: "SENDING" },
			},
		});
		return {
			...task,
			recipientEmail: recipient.email,
			companyName: company.name,
		};
	});
	if (!claimed) return { status: "SKIPPED" };
	const ready = await customerPoolNotificationTransaction(db, async (tx) => {
		const task = await tx.customerPoolNotification.findFirst({
			where: {
				id,
				sendLeaseId: leaseId,
				status: "SENDING",
				sendLeaseUntil: { gt: new Date() },
			},
		});
		if (!task) return false;
		if (await eligible(tx, task, new Date())) return true;
		const updated = await tx.customerPoolNotification.updateMany({
			where: { id, sendLeaseId: leaseId, status: "SENDING" },
			data: {
				status: "CANCELLED",
				sendLeaseUntil: null,
				version: { increment: 1 },
			},
		});
		if (updated.count !== 1) throw new ConflictException("公海提醒任务已变化");
		await tx.accessAudit.create({
			data: {
				actorId: task.recipientId,
				action: "customer.pool.notification.cancel",
				targetId: id,
				before: { status: "SENDING" },
				after: { status: "CANCELLED" },
			},
		});
		return false;
	});
	if (!ready) return { status: "SKIPPED" };
	let status = "SENT";
	try {
		await send(configuration, {
			id,
			recipient: claimed.recipientEmail,
			companyName: claimed.companyName,
			date: now,
		});
	} catch (error) {
		status =
			error instanceof MailSubmissionError && error.outcome === "rejected"
				? "FAILED"
				: "UNKNOWN";
	}
	await customerPoolNotificationTransaction(db, async (tx) => {
		const updated = await tx.customerPoolNotification.updateMany({
			where: {
				id,
				sendLeaseId: leaseId,
				status: { in: ["SENDING", "UNKNOWN"] },
			},
			data: {
				status,
				sendLeaseUntil: null,
				...(status === "SENT" ? { deliveredAt: new Date() } : {}),
				version: { increment: 1 },
			},
		});
		if (updated.count !== 1)
			throw new ConflictException("公海提醒提交结果尚未保存");
		await tx.accessAudit.create({
			data: {
				actorId: claimed.recipientId,
				action: "customer.pool.notification.result",
				targetId: id,
				after: { status },
			},
		});
	});
	return { status };
}

export async function recoverCustomerPoolNotificationDelivery(
	db: Db,
	now = new Date(),
) {
	return customerPoolNotificationTransaction(db, async (tx) => {
		const tasks = await tx.customerPoolNotification.findMany({
			where: { status: "SENDING", sendLeaseUntil: { lte: now } },
			orderBy: [{ sendLeaseUntil: "asc" }, { id: "asc" }],
			take: 25,
			select: { id: true, version: true, recipientId: true },
		});
		for (const task of tasks) {
			const updated = await tx.customerPoolNotification.updateMany({
				where: {
					id: task.id,
					version: task.version,
					status: "SENDING",
					sendLeaseUntil: { lte: now },
				},
				data: {
					status: "UNKNOWN",
					sendLeaseUntil: null,
					version: { increment: 1 },
				},
			});
			if (updated.count !== 1)
				throw new ConflictException("公海提醒任务已变化");
			await tx.accessAudit.create({
				data: {
					actorId: task.recipientId,
					action: "customer.pool.notification.recover",
					targetId: task.id,
					before: { status: "SENDING" },
					after: { status: "UNKNOWN" },
				},
			});
		}
		return { recovered: tasks.length };
	});
}
