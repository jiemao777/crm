import { type Db, db, type Prisma } from "@crm/db";
import {
	activeAccessMember,
	recordActionAllowed,
} from "@crm/db/access-runtime";
import {
	CustomerDuplicateScopeError,
	customerAutomaticMatchingScope,
} from "@crm/db/customer-duplicate-check";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";

type TaskTarget = {
	userId: string | null;
	companyId?: string | null;
	contactId?: string | null;
	dealId?: string | null;
	emailThreadId?: string | null;
};

export async function taskAccessAllowed(
	task: TaskTarget & { id?: string },
	database: Db = db,
) {
	if (task.id) {
		const pending = await database.agentTask.findUnique({
			where: { id: task.id },
			select: {
				kind: true,
				calendarEventId: true,
				finishedAt: true,
				userId: true,
				companyId: true,
				contactId: true,
				dealId: true,
				emailThreadId: true,
			},
		});
		if (!pending || pending.finishedAt) return false;
		if (pending.kind === "meeting-prep") {
			if (!pending.userId || !pending.contactId || !pending.calendarEventId)
				return false;
			try {
				const scope = await customerAutomaticMatchingScope(
					database,
					pending.userId,
				);
				const contact = await database.contact.findUnique({
					where: { id: pending.contactId },
					select: { companyId: true },
				});
				if (!contact) return false;
				const now = new Date();
				if (
					!(await database.calendarEvent.findFirst({
						where: {
							id: pending.calendarEventId,
							status: { not: "cancelled" },
							startsAt: {
								gt: now,
								lte: new Date(now.getTime() + 7 * 86400000),
							},
							syncs: { some: { userId: pending.userId } },
							attendees: { some: { contactId: pending.contactId } },
							...(Object.keys(scope).length ? { company: { is: scope } } : {}),
						},
						select: { id: true },
					}))
				)
					return false;
				if (
					Object.keys(scope).length &&
					(!contact.companyId ||
						!(await database.company.findFirst({
							where: { AND: [{ id: contact.companyId }, scope] },
							select: { id: true },
						})))
				)
					return false;
			} catch (error) {
				if (error instanceof CustomerDuplicateScopeError) return false;
				throw error;
			}
		}
		const sameActorAndTarget =
			pending.userId === task.userId &&
			pending.companyId === (task.companyId ?? null) &&
			pending.contactId === (task.contactId ?? null) &&
			pending.dealId === (task.dealId ?? null) &&
			pending.emailThreadId === (task.emailThreadId ?? null);
		if (!sameActorAndTarget && !(await targetAccessAllowed(pending, database)))
			return false;
	}
	return targetAccessAllowed(task, database);
}

async function targetAccessAllowed(
	task: TaskTarget,
	database: Db,
): Promise<boolean> {
	if (!(await customerTaskIsActive(database, task))) return false;
	if (!task.userId) return true;
	if (!(await activeAccessMember(database, task.userId))) return false;
	if (task.emailThreadId) {
		const thread = await database.emailThread.findUnique({
			where: { id: task.emailThreadId },
			select: { companyId: true, contactId: true, dealId: true },
		});
		if (
			!thread ||
			!(await targetAccessAllowed({ ...thread, userId: task.userId }, database))
		)
			return false;
	}
	if (
		task.companyId &&
		!(await recordActionAllowed(
			database,
			task.userId,
			"company",
			task.companyId,
		))
	)
		return false;
	if (
		task.contactId &&
		!(await recordActionAllowed(
			database,
			task.userId,
			"contact",
			task.contactId,
		))
	)
		return false;
	if (task.dealId) {
		const deal = await database.deal.findUnique({
			where: { id: task.dealId },
			select: { companyId: true },
		});
		if (
			!deal ||
			!(await recordActionAllowed(
				database,
				task.userId,
				"company",
				deal.companyId,
			))
		)
			return false;
	}
	return true;
}

type AgentSession = {
	auth: {
		current?: {
			principalType?: string;
			principalId?: string;
			attributes?: Record<string, unknown>;
		} | null;
	};
};

export function sessionUserId(session: AgentSession) {
	const auth = session.auth.current;
	return typeof auth?.attributes?.userId === "string"
		? auth.attributes.userId
		: auth?.principalType === "user"
			? auth.principalId
			: undefined;
}

export async function assertAgentWrite(
	session: AgentSession,
	target: { companyId?: string; contactId?: string; dealId?: string },
	transaction?: Prisma.TransactionClient,
) {
	const auth = session.auth.current;
	const userId = sessionUserId(session);
	const taskId =
		typeof auth?.attributes?.taskId === "string"
			? auth.attributes.taskId
			: undefined;
	if (!userId && !taskId) return;
	if (transaction && taskId)
		await transaction.$queryRaw`SELECT id FROM "agentTask" WHERE id=${taskId} FOR UPDATE`;
	if (
		!(await taskAccessAllowed(
			{
				...target,
				userId: userId ?? null,
				id: taskId,
			},
			transaction ? (transaction as Db) : db,
		))
	)
		throw new Error("当前用户已失去此记录的操作权限");
}
