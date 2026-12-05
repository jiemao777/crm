import type { Db } from "@crm/db";
import { activeCustomerReadScopes } from "@crm/db/customer-lifecycle-scopes";
import type { AccessService, RequestAuthorization } from "./access.service";

export async function authenticatedAccessContext(
	db: Db,
	access: AccessService,
	userId: string,
	path: string,
	mutation: boolean,
	authorization?: RequestAuthorization,
) {
	const context = await access.requestContext(
		userId,
		path,
		mutation,
		authorization,
	);
	const [alias] = path.split(".");
	if (
		!alias ||
		![
			"companies",
			"contacts",
			"deals",
			"activities",
			"customerPool",
			"customerExportJobs",
			"customerOwnership",
			"customerResourceSharing",
		].includes(alias)
	)
		return context;
	const [schema] = await db.$queryRaw<
		Array<{ available: boolean }>
	>`SELECT to_regclass('"customerRecycleEntry"') IS NOT NULL AS available`;
	if (!schema?.available) return context;
	return {
		...(context ?? { userId, grants: [], scopes: {} }),
		readScopes: activeCustomerReadScopes(
			alias === "companies" || alias === "customerPool",
		),
	};
}
