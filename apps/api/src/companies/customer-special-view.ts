import type { Db, Prisma } from "@crm/db";
import { readableCustomerMonitor } from "@crm/db/customer-monitor";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import type { CompanyListInput } from "./companies.contracts";
import { customerPoolForecast } from "./customer-pool-forecast";

export async function customerSpecialView(
	db: Db,
	input: CompanyListInput,
	userId?: string,
) {
	if (!input.view || input.view === "all")
		return {
			where: {} as Prisma.CompanyWhereInput,
			dueDates: new Map<string, string>(),
		};
	if (!userId) throw new ForbiddenException("需要当前用户身份");
	const access = new AccessService(db);
	await access.assert(userId, "company", "read");
	if (input.view === "poolSoon") {
		const forecast = await customerPoolForecast(
			db,
			await access.scope(userId, "company", "read"),
		);
		return {
			where: { id: { in: forecast.rows.map((row) => row.companyId) } },
			dueDates: new Map(forecast.rows.map((row) => [row.companyId, row.dueAt])),
		};
	}
	const result = await readableCustomerMonitor(db, userId);
	const signals = result.signals.filter(
		(row) => row.category === input.view || row.subgroup === input.view,
	);
	return {
		where: { id: { in: [...new Set(signals.map((row) => row.companyId))] } },
		dueDates: new Map<string, string>(),
	};
}
