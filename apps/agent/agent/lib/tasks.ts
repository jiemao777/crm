import { type Db, db, Prisma } from "@crm/db";
import { PRIORITY, withTaskKindLock } from "@crm/db/agent-tasks";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { OPEN_INQUIRY_STAGES } from "@crm/db/deal-stage";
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

const subjectFields = {
	id: true,
	contactId: true,
	companyId: true,
	emailThreadId: true,
	kind: true,
} as const;

export async function completeTask(
	taskId: string,
	outcome: string,
	sessionId?: string,
): Promise<TaskSubject | null> {
	const [completed] = await db.agentTask.updateManyAndReturn({
		where: { id: taskId, finishedAt: null },
		data: {
			finishedAt: new Date(),
			outcome: outcome.slice(0, 500),
			...(sessionId ? { sessionId } : {}),
		},
		select: subjectFields,
	});

	return completed ?? null;
}

export async function taskSubject(taskId: string): Promise<TaskSubject | null> {
	return db.agentTask.findUnique({
		where: { id: taskId },
		select: subjectFields,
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

type TaskInput = {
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
};

export async function scheduleTask(input: TaskInput): Promise<{ id: string }> {
	const task = await scheduleIfActive(db, input);
	if (!task) throw new Error("Cannot schedule a task for a recycled customer.");
	return task;
}

async function scheduleIfActive(database: Db, input: TaskInput) {
	return withTaskKindLock(database, input.kind, async (tx) => {
		if (!(await customerTaskIsActive(tx, input, true))) return null;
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

export async function scheduleInquirySweep(database: Db = db) {
	const pageSize = 200;
	let after: string | undefined;
	while (true) {
		const open: { id: string }[] = await database.deal.findMany({
			where: {
				stage: { in: [...OPEN_INQUIRY_STAGES] },
				...(after !== undefined ? { id: { gt: after } } : {}),
			},
			orderBy: { id: "asc" },
			take: pageSize,
			select: { id: true },
		});
		for (const inquiry of open) {
			await scheduleIfActive(database, {
				dealId: inquiry.id,
				kind: "inquiry-intelligence",
				reason: "Nightly intelligence sweep",
				dueAt: new Date(),
				priority: PRIORITY.sweep,
				budget: 4,
			});
		}
		if (open.length < pageSize) return;
		after = open.at(-1)?.id;
	}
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
