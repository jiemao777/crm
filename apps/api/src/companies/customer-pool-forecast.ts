import type { Db, Prisma } from "@crm/db";
import { customerPoolForecastWindows } from "./customer-pool-rule-candidates";

const PAGE_SIZE = 200;
const VISIBILITY_BATCH_SIZE = 1000;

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
		const windows = await customerPoolForecastWindows(
			db,
			rule.id,
			now,
			horizon,
		);
		for (const { dueAt, filters } of windows) {
			let cursor: string | undefined;
			do {
				const page: { id: string }[] = await db.company.findMany({
					where: {
						AND: [
							...filters,
							visible,
							{ recycleEntry: null },
							...(cursor ? [{ id: { gt: cursor } }] : []),
						],
					},
					orderBy: { id: "asc" },
					take: PAGE_SIZE,
					select: { id: true },
				});
				for (const row of page) {
					const existing = dates.get(row.id);
					if (!existing || dueAt < existing.dueAt)
						dates.set(row.id, { companyId: row.id, dueAt, ruleId: rule.id });
				}
				cursor = page.length === PAGE_SIZE ? page.at(-1)?.id : undefined;
			} while (cursor);
		}
	}
	const ids = [...dates.keys()];
	for (let i = 0; i < ids.length; i += VISIBILITY_BATCH_SIZE) {
		const batch = ids.slice(i, i + VISIBILITY_BATCH_SIZE);
		const readable = await db.company.findMany({
			where: {
				AND: [
					visible,
					{ id: { in: batch }, poolState: "PRIVATE", recycleEntry: null },
				],
			},
			select: { id: true },
		});
		const remaining = new Set(readable.map((row) => row.id));
		for (const id of batch) if (!remaining.has(id)) dates.delete(id);
	}
	return {
		checkedAt: now.toISOString(),
		rows: [...dates.values()].sort(
			(a, b) =>
				a.dueAt.localeCompare(b.dueAt) ||
				a.companyId.localeCompare(b.companyId),
		),
	};
}
