import { expect, test } from "bun:test";
import {
	DEFAULT_ACCESS_ROLES,
	grantScopes,
	parseGrants,
	validGrant,
} from "../src/access-policy";

test("customer release and public pool claim are independent permissions", () => {
	const grants = parseGrants([
		{ resource: "company", action: "update", scope: "all" },
		{ resource: "company", action: "assign", scope: "all" },
		{ resource: "settings", action: "manage", scope: "all" },
	]);
	expect(grantScopes(grants, "company", "release")).toEqual([]);
	expect(grantScopes(grants, "customer_pool", "claim")).toEqual([]);
	expect(
		validGrant({ resource: "company", action: "release", scope: "own" }),
	).toBe(true);
	expect(
		validGrant({ resource: "customer_pool", action: "claim", scope: "all" }),
	).toBe(true);
	expect(
		validGrant({ resource: "company", action: "claim", scope: "all" }),
	).toBe(false);
	expect(
		validGrant({ resource: "customer_pool", action: "release", scope: "all" }),
	).toBe(false);
});

test("existing default business roles do not gain newly introduced pool operations", () => {
	for (const role of DEFAULT_ACCESS_ROLES) {
		expect(
			role.grants.some((grant) => grant.resource === "customer_pool"),
		).toBe(false);
		expect(role.grants.some((grant) => grant.action === "release")).toBe(false);
	}
});
