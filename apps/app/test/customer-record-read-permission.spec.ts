import { expect, test } from "bun:test";
import { customerRecordReadPermission } from "../lib/customer-record-read-permission";
import type { RouterOutputs } from "../lib/trpc/types";

const permission: RouterOutputs["access"]["me"] = {
	userId: "owned-member",
	systemRole: "member",
	enabled: true,
	policyVersion: 1,
	memberVersion: 1,
	teamIds: [],
	managedTeamIds: [],
	grants: [
		{ resource: "company", action: "read", scope: "own" },
		{ resource: "company", action: "update", scope: "own" },
		{ resource: "followup", action: "update", scope: "own" },
	],
	roles: [
		{
			id: "owned-role",
			name: "Owned role",
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "update", scope: "own" },
				{ resource: "followup", action: "update", scope: "own" },
			],
		},
	],
};

test("edit withdrawal retains the same customer read cache identity without changing live grants", () => {
	const readOnly = {
		...permission,
		grants: permission.grants.slice(0, 1),
		roles: permission.roles.map((role) => ({
			...role,
			grants: role.grants.slice(0, 1),
		})),
	};
	expect(customerRecordReadPermission(readOnly)).toEqual(
		customerRecordReadPermission(permission),
	);
	expect(permission.grants).toHaveLength(3);
	expect(permission.roles[0]?.grants).toHaveLength(3);
});

test("read withdrawal and identity or department changes invalidate the customer read cache", () => {
	const original = customerRecordReadPermission(permission);
	expect(
		customerRecordReadPermission({ ...permission, grants: [], roles: [] }),
	).not.toEqual(original);
	for (const changed of [
		{ ...permission, userId: "different-member" },
		{ ...permission, teamIds: ["different-department"] },
		{ ...permission, managedTeamIds: ["different-department"] },
		{ ...permission, policyVersion: 2 },
		{ ...permission, memberVersion: 2 },
		{ ...permission, enabled: false },
	])
		expect(customerRecordReadPermission(changed)).not.toEqual(original);
	expect(customerRecordReadPermission(undefined)).toBeUndefined();
});

test("following operation withdrawal preserves read identity and leaves live operation grants intact", () => {
	const grants = [
		...permission.grants,
		{
			resource: "company" as const,
			action: "share" as const,
			scope: "own" as const,
		},
		{
			resource: "company" as const,
			action: "cancel_following" as const,
			scope: "own" as const,
		},
		{
			resource: "company" as const,
			action: "remove_follower" as const,
			scope: "all" as const,
		},
	];
	const before = {
		...permission,
		grants,
		roles: permission.roles.map((role) => ({ ...role, grants })),
	};
	expect(customerRecordReadPermission(before)).toEqual(
		customerRecordReadPermission(permission),
	);
	expect(
		before.grants.some((grant) => grant.action === "cancel_following"),
	).toBe(true);
	expect(
		before.roles[0]?.grants.some((grant) => grant.action === "remove_follower"),
	).toBe(true);
});
