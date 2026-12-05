import type { Db, Prisma } from "@crm/db";
import { scopedCustomerOwners } from "@crm/db/access-runtime";
import { BadRequestException } from "@nestjs/common";

export function companyListScope(
	scope: "all" | "mine" | "followed",
	userId?: string,
): Prisma.CompanyWhereInput {
	if (scope === "all") return { poolState: "PRIVATE" };
	if (!userId)
		throw new BadRequestException(
			"A current user is required for personal customers.",
		);
	return scope === "followed"
		? { poolState: "PRIVATE", customerFollows: { some: { userId } } }
		: { poolState: "PRIVATE", ...scopedCustomerOwners([userId]) };
}

export async function followedCompanyOrder(
	db: Db,
	where: Prisma.CompanyWhereInput,
	userId: string,
) {
	const rows = await db.company.findMany({
		where,
		select: {
			id: true,
			lastActivityAt: true,
			customerFollows: { where: { userId }, select: { createdAt: true } },
		},
	});
	const ranked = rows.map((row) => {
		const followedAt = row.customerFollows[0]?.createdAt.getTime() ?? 0;
		const activityAt = row.lastActivityAt?.getTime() ?? 0;
		return {
			id: row.id,
			followedAt,
			activityAt,
			updated: activityAt > followedAt,
		};
	});
	ranked.sort((left, right) =>
		left.updated !== right.updated
			? left.updated
				? -1
				: 1
			: left.updated
				? right.activityAt - left.activityAt || left.id.localeCompare(right.id)
				: right.followedAt - left.followedAt || left.id.localeCompare(right.id),
	);
	return ranked.map((row) => row.id);
}
