import { expect, test } from "bun:test";
import {
	type AccessGrant,
	DEFAULT_ACCESS_ROLES,
	grantScopes,
	parseGrants,
	RESOURCE_ACTIONS,
	validGrant,
} from "@crm/db/access-policy";
import { accessGrantInput } from "../src/access/access.contracts";

function productGrantsOf(grants: readonly AccessGrant[]) {
	return grants.filter((grant) => grant.resource === "product");
}

test("product edit grants do not confer either code edit capability", () => {
	const grants = parseGrants([
		{ resource: "product", action: "update", scope: "all" },
	]);
	expect(grantScopes(grants, "product", "update")).toEqual(["all"]);
	expect(grantScopes(grants, "product", "edit_code_update")).toEqual([]);
	expect(grantScopes(grants, "product", "edit_code_create")).toEqual([]);
	for (const action of [
		"edit_code_create",
		"edit_code_update",
		"manage",
		"export",
	])
		expect(
			accessGrantInput.safeParse({ resource: "product", action, scope: "all" })
				.success,
		).toBe(true);
});

test("every default role ships the full product capability", () => {
	const expected: AccessGrant[] = RESOURCE_ACTIONS.product.map((action) => ({
		resource: "product" as const,
		action,
		scope: "all" as const,
	}));
	for (const role of DEFAULT_ACCESS_ROLES)
		expect(productGrantsOf(role.grants)).toEqual(expected);
});

test("product catalogue grants reject unsupported record scopes and mail actions", () => {
	for (const scope of [
		"own",
		"team",
		"shared",
		"department",
		"department_tree",
		"managed_department_tree",
	])
		expect(validGrant({ resource: "product", action: "read", scope })).toBe(
			false,
		);
	expect(
		accessGrantInput.safeParse({
			resource: "product",
			action: "send",
			scope: "all",
		}).success,
	).toBe(false);
});
