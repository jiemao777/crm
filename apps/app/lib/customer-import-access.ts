import { type AccessGrant, grantScopes } from "@crm/db/access-policy";

export function canImportPublicCustomers(
	permission:
		| { enabled: boolean; systemRole: string; grants: AccessGrant[] }
		| undefined,
) {
	if (!permission) return false;
	return permission.enabled
		? (["read", "create"] as const).every((action) =>
				grantScopes(permission.grants, "customer_pool", action).includes("all"),
			)
		: ["owner", "admin"].includes(permission.systemRole);
}
