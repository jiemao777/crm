import { db, Prisma } from "@crm/db";
import { withTaskKindLock } from "@crm/db/agent-tasks";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { PDF_OCR_KIND } from "@crm/db/pdf-tools-contracts";
import { taskAccessAllowed } from "./access";

export type LeasedTask = {
	id: string;
	contactId: string | null;
	companyId: string | null;
	dealId: string | null;
	emailThreadId: string | null;
	userId: string | null;
	allowCreate: boolean;
	kind: string;
	reason: string;
	budget: number;
	attempts: number;
	priority: number;
	dueAt: Date;
};

export type TaskSubject = {
	id: string;
	contactId: string | null;
	companyId: string | null;
	emailThreadId: string | null;
	kind: string;
};

const LEASE_MS = 10 * 60_000;

export const MAX_ATTEMPTS = 3;

export { DIRECT_KINDS } from "@crm/db/agent-tasks";

export async function claimDue(
	limit: number,
	kinds: { only: readonly string[] } | { except: readonly string[] },
	leaseMs = LEASE_MS,
): Promise<LeasedTask[]> {
	const now = new Date();
	const until = new Date(now.getTime() + leaseMs);

	const list = "only" in kinds ? kinds.only : kinds.except;
	if ("only" in kinds && list.length === 0) return [];

	const match = Prisma.sql`t2.kind ${"only" in kinds ? Prisma.sql`IN` : Prisma.sql`NOT IN`} (${Prisma.join(list)})`;

	const claimed = await db.$queryRaw<LeasedTask[]>`
		UPDATE "agentTask" AS t
		SET "leasedUntil" = ${until},
			"startedAt" = COALESCE(t."startedAt", ${now}),
			"attempts" = t."attempts" + 1
		FROM (
			SELECT t2.id FROM "agentTask" AS t2
			WHERE t2."finishedAt" IS NULL
				AND t2."dueAt" <= ${now}
				AND (t2."leasedUntil" IS NULL OR t2."leasedUntil" < ${now})
				AND t2."attempts" < ${MAX_ATTEMPTS}
				AND ${match}
			ORDER BY t2."priority" DESC, t2."dueAt" ASC
			LIMIT ${limit}
			FOR UPDATE SKIP LOCKED
		) AS due
		WHERE t.id = due.id
		RETURNING t.id, t."contactId", t."companyId", t."emailThreadId",
			t."dealId",
			t."userId", t."allowCreate", t.kind, t.reason, t.budget, t.attempts,
			t.priority, t."dueAt";
	`;

	const permitted: LeasedTask[] = [];
	for (const task of claimed) {
		if (await taskAccessAllowed(task)) permitted.push(task);
		else await completeTask(task.id, "Cancelled: access was revoked.");
	}
	return permitted.sort(
		(a, b) => b.priority - a.priority || a.dueAt.getTime() - b.dueAt.getTime(),
	);
}

export async function retireExhausted(
	queue: "background" | "ocr" = "background",
): Promise<TaskSubject[]> {
	const now = new Date();
	const match =
		queue === "ocr"
			? Prisma.sql`t.kind = ${PDF_OCR_KIND}`
			: Prisma.sql`t.kind <> ${PDF_OCR_KIND}`;
	const outcome =
		queue === "ocr"
			? "OCR_FAILED"
			: `Gave up after ${MAX_ATTEMPTS} attempts: the session never reported back.`;

	return db.$queryRaw<TaskSubject[]>`
		UPDATE "agentTask" AS t
		SET "finishedAt" = ${now},
			"outcome" = ${outcome}
		WHERE t."finishedAt" IS NULL
			AND ${match}
			AND t."attempts" >= ${MAX_ATTEMPTS}
			AND (t."leasedUntil" IS NULL OR t."leasedUntil" < ${now})
		RETURNING t.id, t."contactId", t."companyId", t."emailThreadId", t.kind;
	`;
}

export async function completeTask(
	taskId: string,
	outcome: string,
	sessionId?: string,
): Promise<TaskSubject | null> {
	const { count } = await db.agentTask.updateMany({
		where: { id: taskId, finishedAt: null },
		data: {
			finishedAt: new Date(),
			outcome: outcome.slice(0, 500),
			...(sessionId ? { sessionId } : {}),
		},
	});

	if (count === 0) return null;

	return db.agentTask.findUnique({
		where: { id: taskId },
		select: {
			id: true,
			contactId: true,
			companyId: true,
			emailThreadId: true,
			kind: true,
		},
	});
}

export async function taskSubject(taskId: string): Promise<TaskSubject | null> {
	return db.agentTask.findUnique({
		where: { id: taskId },
		select: {
			id: true,
			contactId: true,
			companyId: true,
			emailThreadId: true,
			kind: true,
		},
	});
}

export async function noteSession(
	taskId: string,
	sessionId: string,
): Promise<void> {
	await db.agentTask.updateMany({
		where: { id: taskId, finishedAt: null },
		data: { sessionId },
	});
}

export async function scheduleTask(input: {
	contactId?: string | null;
	companyId?: string | null;
	dealId?: string | null;
	emailThreadId?: string | null;
	userId?: string | null;
	allowCreate?: boolean;
	kind: string;
	reason: string;
	dueAt: Date;
	priority?: number;
	budget?: number;
}): Promise<{ id: string }> {
	return withTaskKindLock(db, input.kind, async (tx) => {
		if (!(await customerTaskIsActive(tx, input, true)))
			throw new Error("Cannot schedule a task for a recycled customer.");
		const subject = {
			contactId: input.contactId ?? null,
			companyId: input.companyId ?? null,
			dealId: input.dealId ?? null,
			emailThreadId: input.emailThreadId ?? null,
		};
		const existing = await tx.agentTask.findFirst({
			where: { kind: input.kind, finishedAt: null, ...subject },
			select: { id: true },
		});

		if (existing) {
			const { count } = await tx.agentTask.updateMany({
				where: { id: existing.id, finishedAt: null },
				data: {
					dueAt: input.dueAt,
					reason: input.reason,
					...(input.userId ? { userId: input.userId } : {}),
				},
			});
			if (count > 0) return existing;
		}

		return tx.agentTask.create({
			data: {
				...subject,
				userId: input.userId ?? null,
				allowCreate: input.allowCreate ?? false,
				kind: input.kind,
				reason: input.reason,
				dueAt: input.dueAt,
				priority: input.priority ?? 0,
				budget: input.budget ?? 4,
			},
			select: { id: true },
		});
	});
}

export async function lastDecision(contactId: string) {
	return db.agentTask.findFirst({
		where: { contactId },
		orderBy: { createdAt: "desc" },
		select: {
			kind: true,
			reason: true,
			dueAt: true,
			finishedAt: true,
			outcome: true,
		},
	});
}

export type { Prisma };
