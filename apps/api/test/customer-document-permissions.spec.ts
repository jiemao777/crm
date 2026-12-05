import { expect, test } from "bun:test";
import {
	DEFAULT_ACCESS_ROLES,
	grantScopes,
	validGrant,
} from "@crm/db/access-policy";

test("customer document actions are independent from customer editing and deletion", () => {
	for (const resource of ["company", "customer_pool"] as const) {
		for (const action of ["download", "delete_document"] as const)
			expect(validGrant({ resource, action, scope: "all" })).toBe(true);
		const grants = [
			{ resource, action: "read" as const, scope: "all" as const },
			{ resource, action: "update" as const, scope: "all" as const },
			{ resource, action: "delete" as const, scope: "all" as const },
		];
		expect(grantScopes(grants, resource, "download")).toEqual([]);
		expect(grantScopes(grants, resource, "delete_document")).toEqual([]);
	}
	for (const resource of ["contact", "mail", "settings"])
		expect(
			validGrant({ resource, action: "delete_document", scope: "all" }),
		).toBe(false);
});

test("default business roles do not acquire new customer document permissions", () => {
	for (const role of DEFAULT_ACCESS_ROLES)
		for (const grant of role.grants)
			if (grant.resource === "company" || grant.resource === "customer_pool") {
				expect(grant.action).not.toBe("download");
				expect(grant.action).not.toBe("delete_document");
			}
});
