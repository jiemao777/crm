import { type Db, Prisma } from "@crm/db";

export async function customerPoolClaimCount(
	db: Db,
	userId: string,
	period: "DAY" | "WEEK" | "MONTH" | "YEAR",
	timezone: string,
	now: Date,
) {
	const unit = { DAY: "day", WEEK: "week", MONTH: "month", YEAR: "year" }[
		period
	];
	const duration = {
		DAY: "1 day",
		WEEK: "1 week",
		MONTH: "1 month",
		YEAR: "1 year",
	}[period];
	const counts = await db.$queryRaw<{ count: bigint }[]>(Prisma.sql`
		SELECT COUNT(*) AS count FROM "customerPoolEvent"
		WHERE "kind" = 'CLAIM' AND "nextOwnerId" = ${userId}
		AND "createdAt" >= ((date_trunc(${unit}, ${now}::timestamptz AT TIME ZONE ${timezone}) AT TIME ZONE ${timezone}) AT TIME ZONE 'UTC')
		AND "createdAt" < (((date_trunc(${unit}, ${now}::timestamptz AT TIME ZONE ${timezone}) + ${duration}::interval) AT TIME ZONE ${timezone}) AT TIME ZONE 'UTC')
	`);
	if (!counts[0]) throw new Error("Missing customer claim count");
	return counts[0].count;
}
