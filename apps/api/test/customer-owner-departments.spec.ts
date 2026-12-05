import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessScope } from "@crm/db/access-policy";
import { withAccess } from "../src/access/access-context";
import { resolveOwnerId } from "../src/crm/access";

test("department assignment targets follow direct, descendant and explicitly managed scopes", async () => {
	let currentScope: AccessScope | null = "department";
	const members = [
		{ userId: "actor", teamIds: ["a"], managedTeamIds: ["b"] },
		{ userId: "direct", teamIds: ["a"], managedTeamIds: [] },
		{ userId: "child", teamIds: ["a-child"], managedTeamIds: [] },
		{ userId: "sibling", teamIds: ["b"], managedTeamIds: [] },
		{ userId: "managed-child", teamIds: ["b-child"], managedTeamIds: [] },
	];
	const db = {
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessRole: {
			findMany: async () => [
				{
					grants: currentScope
						? [{ resource: "company", action: "assign", scope: currentScope }]
						: [],
				},
			],
		},
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessMember: {
			findUnique: async ({ where }: { where: { userId: string } }) =>
				members.find((row) => row.userId === where.userId) ?? null,
			findMany: async ({
				where,
			}: {
				where: {
					teamIds?: { hasSome: string[] };
					managedTeamIds?: { hasSome: string[] };
				};
			}) =>
				members.filter((row) =>
					where.teamIds
						? row.teamIds.some((id) => where.teamIds?.hasSome.includes(id))
						: row.managedTeamIds.some((id) =>
								where.managedTeamIds?.hasSome.includes(id),
							),
				),
		},
		accessTeam: {
			findMany: async () => [
				{ id: "a", parentId: null },
				{ id: "a-child", parentId: "a" },
				{ id: "b", parentId: null },
				{ id: "b-child", parentId: "b" },
			],
		},
	} as unknown as Db;
	const assign = (
		scope: AccessScope,
		owner: string,
		freshScope: AccessScope | null = scope,
	) => {
		currentScope = freshScope;
		return withAccess(
			{
				userId: "actor",
				grants: [{ resource: "company", action: "assign", scope }],
				scopes: {},
			},
			() => resolveOwnerId(db, "actor", owner, "company"),
		);
	};
	expect(await assign("department", "direct")).toBe("direct");
	await expect(assign("all", "direct", null)).rejects.toThrow(
		"分配负责人的权限",
	);
	await expect(assign("all", "child", "department")).rejects.toThrow(
		"授权范围",
	);
	await expect(assign("department", "child", "all")).rejects.toThrow(
		"授权范围",
	);
	await expect(assign("department", "child")).rejects.toThrow("授权范围");
	expect(await assign("department_tree", "child")).toBe("child");
	await expect(assign("department_tree", "sibling")).rejects.toThrow(
		"授权范围",
	);
	expect(await assign("managed_department_tree", "managed-child")).toBe(
		"managed-child",
	);
	await expect(assign("managed_department_tree", "direct")).rejects.toThrow(
		"授权范围",
	);
	const actor = members.find((member) => member.userId === "actor");
	if (!actor) throw new Error("Fixture actor missing");
	actor.managedTeamIds = [];
	await expect(assign("managed_department_tree", "sibling")).rejects.toThrow(
		"授权范围",
	);
});
