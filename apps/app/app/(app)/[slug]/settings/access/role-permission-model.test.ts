import { describe, expect, test } from "bun:test";
import {
	ACCESS_SCOPES,
	type AccessGrant,
	RESOURCE_ACTIONS,
	validGrant,
} from "@crm/db/access-policy";
import {
	moduleSelection,
	permissionScopes,
	roleMembership,
	togglePermission,
	togglePermissionModule,
} from "./role-permission-model";

describe("role permission editor preservation", () => {
	const grants: AccessGrant[] = [
		{ resource: "company", action: "read", scope: "own" },
		{ resource: "company", action: "read", scope: "shared" },
		{ resource: "customer_pool", action: "claim", scope: "all" },
	];
	test("partner approvals include read access only for the selected record type", () => {
		for (const resource of ["supplier", "logistics"] as const) {
			const next = togglePermission(grants, resource, "approve", true, "own");
			expect(next).toEqual([
				...grants,
				{ resource, action: "read", scope: "all" },
				{ resource, action: "approve", scope: "all" },
			]);
			expect(togglePermission(next, resource, "read", false, "all")).toEqual(
				grants,
			);
			const visible = ["read", "create"] as const;
			const selected = togglePermissionModule(
				grants,
				resource,
				true,
				"all",
				visible,
			);
			expect(moduleSelection(selected, resource, visible)).toBe(true);
			expect(permissionScopes(selected, resource, "approve")).toEqual([]);
		}
	});

	test("existing mixed scopes survive checking an enabled action", () => {
		expect(togglePermission(grants, "company", "read", true, "all")).toEqual(
			grants,
		);
		expect(permissionScopes(grants, "company", "read")).toEqual([
			"own",
			"shared",
		]);
	});
	test("unchecking affects only the selected action", () => {
		expect(togglePermission(grants, "company", "read", false, "all")).toEqual(
			grants.slice(2),
		);
	});
	test("every default produces a valid grant without widening unsupported mail scope", () => {
		for (const [resource, actions] of Object.entries(RESOURCE_ACTIONS))
			for (const action of actions)
				for (const scope of ACCESS_SCOPES) {
					const result = togglePermission(
						[],
						resource as AccessGrant["resource"],
						action,
						true,
						scope,
					);
					expect(result.every(validGrant)).toBe(true);
				}
		expect(
			togglePermission([], "mail", "send", true, "department")[0]?.scope,
		).toBe("own");
	});
	test("membership changes preserve other roles and avoid duplicates", () => {
		expect(roleMembership(["other", "target"], "target", false)).toEqual([
			"other",
		]);
		expect(roleMembership(["other"], "target", true)).toEqual([
			"other",
			"target",
		]);
		expect(roleMembership(["other", "target"], "target", true)).toEqual([
			"other",
			"target",
		]);
	});
	test("module selection fills missing actions without replacing mixed scopes or other modules", () => {
		expect(moduleSelection(grants, "company")).toBe("indeterminate");
		const selected = togglePermissionModule(
			grants,
			"company",
			true,
			"department",
		);
		expect(moduleSelection(selected, "company")).toBe(true);
		expect(permissionScopes(selected, "company", "read")).toEqual([
			"own",
			"shared",
		]);
		expect(selected.filter((grant) => grant.resource !== "company")).toEqual(
			grants.slice(2),
		);
		expect(selected.every(validGrant)).toBe(true);
		expect(togglePermissionModule(selected, "company", true, "all")).toEqual(
			selected,
		);
		const cleared = togglePermissionModule(selected, "company", false, "all");
		expect(moduleSelection(cleared, "company")).toBe(false);
		expect(cleared).toEqual(grants.slice(2));
	});
	test("whole-module defaults preserve the same legal scope fallback for every resource", () => {
		for (const resource of Object.keys(
			RESOURCE_ACTIONS,
		) as AccessGrant["resource"][])
			for (const scope of ACCESS_SCOPES) {
				const selected = togglePermissionModule([], resource, true, scope);
				expect(selected.every(validGrant)).toBe(true);
				expect(moduleSelection(selected, resource)).toBe(true);
			}
		expect(
			permissionScopes(
				togglePermissionModule([], "mail", true, "department"),
				"mail",
				"read",
			),
		).toEqual(["own"]);
	});
});
