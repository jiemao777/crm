import { expect, test } from "bun:test";
import {
	DEFAULT_ACCESS_ROLES,
	grantScopes,
	validGrant,
} from "@crm/db/access-policy";

test("merge is a distinct customer action without implicit business grants", () => {
	for (const scope of [
		"own",
		"department",
		"department_tree",
		"managed_department_tree",
		"all",
		"shared",
	])
		expect(validGrant({ resource: "company", action: "merge", scope })).toBe(
			true,
		);
	for (const resource of ["contact", "customer_pool", "mail"])
		expect(validGrant({ resource, action: "merge", scope: "all" })).toBe(false);
	expect(
		grantScopes(
			[
				{ resource: "company", action: "update", scope: "all" },
				{ resource: "company", action: "delete", scope: "all" },
			],
			"company",
			"merge",
		),
	).toEqual([]);
	for (const role of DEFAULT_ACCESS_ROLES)
		expect(grantScopes(role.grants, "company", "merge")).toEqual([]);
});

test("following exit actions require explicit grants without changing existing role defaults", () => {
	for (const action of ["cancel_following", "remove_follower"] as const) {
		expect(validGrant({ resource: "company", action, scope: "own" })).toBe(
			true,
		);
		expect(validGrant({ resource: "contact", action, scope: "all" })).toBe(
			false,
		);
		for (const role of DEFAULT_ACCESS_ROLES)
			expect(grantScopes(role.grants, "company", action)).toEqual([]);
	}
});

test("transfer grants do not grant reassignment or expand default roles", () => {
	expect(
		validGrant({
			resource: "company",
			action: "reassign",
			scope: "managed_department_tree",
		}),
	).toBe(true);
	expect(
		validGrant({ resource: "contact", action: "reassign", scope: "all" }),
	).toBe(false);
	expect(
		grantScopes(
			[{ resource: "company", action: "assign", scope: "all" }],
			"company",
			"reassign",
		),
	).toEqual([]);
	for (const role of DEFAULT_ACCESS_ROLES)
		expect(grantScopes(role.grants, "company", "reassign")).toEqual([]);
});
