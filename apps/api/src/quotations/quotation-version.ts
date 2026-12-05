import type { Prisma } from "@crm/db";

export async function nextQuotationVersion(
	tx: Prisma.TransactionClient,
	dealId: string | null,
	rootQuotationId: string,
) {
	await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${dealId ?? rootQuotationId}))`;
	const latest = await tx.quotation.findFirst({
		where: dealId ? { dealId } : { dealId: null, rootQuotationId },
		orderBy: { version: "desc" },
		select: { version: true },
	});
	return (latest?.version ?? 0) + 1;
}
