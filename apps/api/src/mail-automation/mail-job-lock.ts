import type { Prisma } from "@crm/db";
import { ConflictException } from "@nestjs/common";

export async function assertMailDraftEditable(
	tx: Pick<Prisma.TransactionClient, "mailSendJob">,
	draftId: string,
	scheduledJobId?: string,
) {
	const jobs = await tx.mailSendJob.findMany({
		where: { draftId, status: { in: ["PENDING", "RUNNING"] } },
		select: { id: true, status: true },
		take: 2,
	});
	if (scheduledJobId) {
		if (
			jobs.length !== 1 ||
			jobs[0]?.id !== scheduledJobId ||
			jobs[0].status !== "RUNNING"
		)
			throw new ConflictException("The scheduled send is no longer active.");
		return;
	}
	if (jobs.length)
		throw new ConflictException(
			"Cancel the scheduled send before changing or sending this draft.",
		);
}
