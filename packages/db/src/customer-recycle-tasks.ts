import type { Prisma } from "./generated/prisma/client";

export async function cancelCustomerRecycleTasks(
	tx: Prisma.TransactionClient,
	companyId: string,
) {
	const contacts = await tx.contact.findMany({
		where: { companyId },
		select: { id: true },
	});
	return tx.agentTask.updateMany({
		where: {
			finishedAt: null,
			OR: [
				{ companyId },
				{ contactId: { in: contacts.map((contact) => contact.id) } },
				{ deal: { is: { companyId } } },
				{
					emailThread: {
						is: {
							OR: [
								{ companyId },
								{ contact: { is: { companyId } } },
								{ deal: { is: { companyId } } },
							],
						},
					},
				},
			],
		},
		data: { finishedAt: new Date(), outcome: "Cancelled: customer recycled." },
	});
}
