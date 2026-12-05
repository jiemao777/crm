import { expect, it } from "bun:test";
import type { Db } from "@crm/db";
import { departmentOwnerIds } from "@crm/db/access-departments";
import { type AccessScope, validGrant } from "@crm/db/access-policy";
import { recordAccessScope, recordActionAllowed } from "@crm/db/access-runtime";
import {
	accessAssignmentInput,
	accessGrantInput,
} from "../src/access/access.contracts";

it("keeps omitted supervisor changes distinct from explicit removal", () => {
	const base = { userId: "actor", roleIds: [], teamIds: [], version: 1 };
	expect(accessAssignmentInput.parse(base).managedTeamIds).toBeUndefined();
	expect(
		accessAssignmentInput.parse({ ...base, managedTeamIds: [] }).managedTeamIds,
	).toEqual([]);
	expect(
		accessGrantInput.safeParse({
			resource: "company",
			action: "read",
			scope: "managed_department_tree",
		}).success,
	).toBe(true);
	expect(
		accessGrantInput.safeParse({
			resource: "mail",
			action: "read",
			scope: "managed_department_tree",
		}).success,
	).toBe(true);
	expect(
		accessGrantInput.safeParse({
			resource: "mail",
			action: "send",
			scope: "managed_department_tree",
		}).success,
	).toBe(false);
});

it("resolves department members without including ancestors or siblings", async () => {
	const nodes = [
		{ id: "root", parentId: null },
		{ id: "a", parentId: "root" },
		{ id: "b", parentId: "root" },
		{ id: "child", parentId: "a" },
	];
	const members = [
		{ userId: "parent", teamIds: ["root"] },
		{ userId: "direct", teamIds: ["a"] },
		{ userId: "descendant", teamIds: ["child"] },
		{ userId: "sibling", teamIds: ["b"] },
		{ userId: "multiple", teamIds: ["a", "child"] },
	];
	let reads = 0;
	const database = {
		accessTeam: {
			findMany: async () => {
				reads += 1;
				return nodes;
			},
		},
		accessMember: {
			findMany: async ({
				where,
			}: {
				where: { teamIds: { hasSome: string[] } };
			}) =>
				members.filter((member) =>
					member.teamIds.some((id) => where.teamIds.hasSome.includes(id)),
				),
		},
	} as unknown as Db;
	expect(await departmentOwnerIds(database, ["a"], false)).toEqual([
		"direct",
		"multiple",
	]);
	expect(await departmentOwnerIds(database, ["a"], true)).toEqual([
		"descendant",
		"direct",
		"multiple",
	]);
	expect(await departmentOwnerIds(database, [], true)).toEqual([]);
	expect(reads).toBe(2);
	await expect(
		departmentOwnerIds(database, ["missing"], true),
	).rejects.toThrow();
	nodes[0] = { id: "root", parentId: "child" };
	await expect(departmentOwnerIds(database, ["a"], false)).rejects.toThrow(
		"hierarchy",
	);
});

it("uses the same department boundary for record reads and writes without granting extra actions", async () => {
	let scope: AccessScope = "department";
	let managedTeamIds: string[] = [];
	const members = [
		{ userId: "actor", teamIds: ["a"], managedTeamIds: [] as string[] },
		{
			userId: "child-owner",
			teamIds: ["child"],
			managedTeamIds: [] as string[],
		},
	];
	const database = {
		user: { findUnique: async () => ({ disabledAt: null }) },
		member: { findUnique: async () => ({ role: "member" }) },
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessRole: {
			findMany: async () => [
				{ grants: [{ resource: "company", action: "read", scope }] },
			],
		},
		accessMember: {
			findUnique: async () => ({
				roleIds: ["role"],
				teamIds: ["a"],
				managedTeamIds,
			}),
			findMany: async ({
				where,
			}: {
				where: {
					teamIds?: { hasSome: string[] };
					managedTeamIds?: { hasSome: string[] };
				};
			}) =>
				members.filter((member) =>
					where.teamIds
						? member.teamIds.some((id) => where.teamIds?.hasSome.includes(id))
						: member.managedTeamIds.some((id) =>
								where.managedTeamIds?.hasSome.includes(id),
							),
				),
		},
		accessTeam: {
			findMany: async () => [
				{ id: "a", parentId: null },
				{ id: "child", parentId: "a" },
			],
		},
		company: { findUnique: async () => ({ ownerId: "child-owner" }) },
	} as unknown as Db;
	expect(
		await recordActionAllowed(database, "actor", "company", "record", "read"),
	).toBe(false);
	scope = "managed_department_tree";
	expect(
		await recordActionAllowed(database, "actor", "company", "record", "read"),
	).toBe(false);
	managedTeamIds = ["a"];
	expect(
		await recordActionAllowed(database, "actor", "company", "record", "read"),
	).toBe(true);
	scope = "department_tree";
	expect(
		await recordActionAllowed(database, "actor", "company", "record", "read"),
	).toBe(true);
	expect(await recordAccessScope(database, "actor", "company")).toEqual({
		AND: [
			{ poolState: "PRIVATE" },
			{
				OR: [
					{ ownerId: { in: ["actor", "child-owner"] } },
					{
						followingMembers: {
							some: { userId: { in: ["actor", "child-owner"] } },
						},
					},
					{ id: { in: [] } },
				],
			},
		],
	});
	expect(
		await recordActionAllowed(database, "actor", "company", "record", "update"),
	).toBe(false);
	expect(validGrant({ resource: "mail", action: "read", scope })).toBe(false);
	expect(validGrant({ resource: "settings", action: "manage", scope })).toBe(
		false,
	);
});
