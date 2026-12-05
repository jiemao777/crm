import type { Db, Prisma } from "@crm/db";
import { customerCountryContinent } from "@crm/db/customer-country-regions";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import type { CompanyListInput } from "./companies.contracts";
import { companyListScope } from "./company-list-scope";
import { customerListFilterWhere } from "./customer-list-filter";

export async function customerResolvedListFilterWhere(
	db: Db,
	input: CompanyListInput,
	userId?: string,
): Promise<Prisma.CompanyWhereInput> {
	const base = customerListFilterWhere(input, userId);
	if (input.continent === "all") return base;
	if (!userId) throw new ForbiddenException("洲别筛选需要当前用户身份");
	const access = new AccessService(db);
	await access.assert(userId, "company", "read");
	const scope = await access.scope(userId, "company", "read");
	const where = { AND: [base, companyListScope(input.scope, userId), scope] };
	const pairs = await db.company.groupBy({
		by: ["country", "countryCode"],
		where,
	});
	const selected = pairs.filter(
		(pair) =>
			customerCountryContinent(pair.countryCode, pair.country) ===
			input.continent,
	);
	return {
		AND: [
			where,
			selected.length
				? {
						OR: selected.map((pair) => ({
							country: pair.country,
							countryCode: pair.countryCode,
						})),
					}
				: { id: { in: [] } },
		],
	};
}
