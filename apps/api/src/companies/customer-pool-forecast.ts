import type { Db, Prisma } from "@crm/db";
import { customerPoolRuleCandidates } from "./customer-pool-rule-candidates";

export async function customerPoolForecast(
	db: Db,
	visible: Prisma.CompanyWhereInput,
	now = new Date(),
) {
	const horizon = new Date(now.getTime() + 7 * 86_400_000);
	const rules = await db.customerPoolRule.findMany({
		where: { enabled: true, startsAt: { lte: horizon } },
		orderBy: { id: "asc" },
		select: { id: true },
	});
	const dates = new Map<
		string,
		{ companyId: string; dueAt: string; ruleId: string }
	>();
	for (const rule of rules) {
		for (let day = 0; day <= 7; day++) {
			const forecastAt = new Date(now.getTime() + day * 86_400_000);
			let cursor: string | undefined;
			do {
				const page = await customerPoolRuleCandidates(
					db,
					rule.id,
					now,
					200,
					cursor,
					undefined,
					forecastAt,
				);
				for (const row of page.candidates) {
					const dueAt = forecastAt.toISOString();
					const existing = dates.get(row.id);
					if (!existing || dueAt < existing.dueAt)
						dates.set(row.id, { companyId: row.id, dueAt, ruleId: rule.id });
				}
				cursor = page.nextCursor ?? undefined;
			} while (cursor);
		}
	}
	const readable = dates.size
		? await db.company.findMany({
				where: {
					AND: [
						visible,
						{
							id: { in: [...dates.keys()] },
							poolState: "PRIVATE",
							recycleEntry: null,
						},
					],
				},
				select: { id: true },
			})
		: [];
	return {
		checkedAt: now.toISOString(),
		rows: readable
			.map(({ id }) => dates.get(id))
			.filter((date) => date !== undefined)
			.sort(
				(a, b) =>
					a.dueAt.localeCompare(b.dueAt) ||
					a.companyId.localeCompare(b.companyId),
			),
	};
}
