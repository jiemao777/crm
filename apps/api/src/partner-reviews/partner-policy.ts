import { WORKSPACE_ID } from "@crm/auth";
import type { Prisma } from "@crm/db";

export async function partnerPolicy(db: Prisma.TransactionClient) {
	const [schema] = await db.$queryRaw<
		{ installed: boolean }[]
	>`SELECT to_regclass('"partnerReviewPolicy"') IS NOT NULL AS installed`;
	return schema?.installed
		? db.partnerReviewPolicy.findUnique({ where: { id: WORKSPACE_ID } })
		: null;
}
