import { assertCustomerCapacityAvailable } from "./customer-capacity";
import { CustomerRecycleTransitionConflict } from "./customer-recycle-transition";
import type { Prisma } from "./generated/prisma/client";

export async function assertCustomerRestoreCapacity(
	tx: Prisma.TransactionClient,
	companyId: string,
) {
	const rows = await tx.$queryRaw<
		Array<{ ownerId: string | null; poolState: string }>
	>`SELECT "ownerId", "poolState" FROM company WHERE id=${companyId} FOR UPDATE`;
	const [company] = rows;
	if (!company || rows.length !== 1)
		throw new CustomerRecycleTransitionConflict();
	if (company.poolState !== "PRIVATE" || !company.ownerId) return;
	await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-restore-capacity:${company.ownerId}`}))`;
	await assertCustomerCapacityAvailable(tx, company.ownerId, 1, {
		excludeRecycled: true,
	});
}
