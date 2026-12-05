import { db, EnrichmentStatus, type Prisma } from "@crm/db";
import { taskAccessAllowed } from "./access";
import type { TaskSubject } from "./tasks";

export async function markRunning(subject: TaskSubject): Promise<void> {
	await write(subject, EnrichmentStatus.RUNNING, null, false);
}

export async function settle(
	subject: TaskSubject,
	status: EnrichmentStatus,
	error?: string,
): Promise<void> {
	await write(subject, status, error ?? null, true);
}

export async function settlePendingTask(
	subject: TaskSubject,
	status: EnrichmentStatus,
	error?: string,
): Promise<boolean> {
	return db.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "agentTask" WHERE id=${subject.id} FOR UPDATE`;
		if (
			!(await taskAccessAllowed(
				{ id: subject.id, userId: null },
				tx as typeof db,
			))
		)
			return false;
		await write(subject, status, error ?? null, true, tx);
		return true;
	});
}

async function write(
	subject: TaskSubject,
	status: EnrichmentStatus,
	error: string | null,
	onlyIfRunning: boolean,
	database: Prisma.TransactionClient = db,
): Promise<void> {
	const data = {
		enrichmentStatus: status,
		enrichmentError: error,
		...(status === EnrichmentStatus.COMPLETE ? { enrichedAt: new Date() } : {}),
	};

	const guard = onlyIfRunning
		? { enrichmentStatus: EnrichmentStatus.RUNNING }
		: {};

	if (subject.contactId) {
		await database.contact.updateMany({
			where: { id: subject.contactId, ...guard },
			data,
		});
	}

	if (subject.companyId) {
		await database.company.updateMany({
			where: { id: subject.companyId, ...guard },
			data,
		});
	}
}
