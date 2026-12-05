import { describe, expect, it } from "bun:test";
import {
	applyMailPresetsInput,
	saveDepartmentInput,
} from "../src/access-hierarchy/access-hierarchy.contracts";
import {
	departmentScopeIds,
	MAIL_ROLE_PRESETS,
	sameMailGrants,
	validateDepartmentTree,
} from "../src/access-hierarchy/access-hierarchy.logic";

describe("department hierarchy and reviewable mail role presets", () => {
	it("keeps department scopes distinct from ancestor and sibling departments", () => {
		const nodes = [
			{ id: "root", name: "Root", parentId: null },
			{ id: "a", name: "A", parentId: "root" },
			{ id: "b", name: "B", parentId: "root" },
			{ id: "child", name: "Child", parentId: "a" },
		];
		expect(departmentScopeIds(nodes, ["a"], false)).toEqual(["a"]);
		expect(departmentScopeIds(nodes, ["a"], true)).toEqual(["a", "child"]);
		expect(departmentScopeIds(nodes, ["a", "child", "b"], true)).toEqual([
			"a",
			"b",
			"child",
		]);
		expect(departmentScopeIds(nodes, [], true)).toEqual([]);
		expect(() => departmentScopeIds(nodes, ["missing"], true)).toThrow(
			"not found",
		);
		expect(() =>
			departmentScopeIds([{ id: "a", name: "A", parentId: "a" }], ["a"], false),
		).toThrow("cycle");
	});
	it("validates a bounded tree and rejects cycles, missing parents and duplicated ids", () => {
		expect(
			validateDepartmentTree([
				{ id: "root", name: "Sales", parentId: null },
				{ id: "child", name: "China", parentId: "root" },
			]).get("child"),
		).toBe(1);
		for (const nodes of [
			[{ id: "a", name: "A", parentId: "a" }],
			[
				{ id: "a", name: "A", parentId: "b" },
				{ id: "b", name: "B", parentId: "a" },
			],
			[{ id: "a", name: "A", parentId: "missing" }],
			[
				{ id: "a", name: "A", parentId: null },
				{ id: "a", name: "B", parentId: null },
			],
		])
			expect(() => validateDepartmentTree(nodes)).toThrow();
		const levels = Array.from({ length: 8 }, (_, index) => ({
			id: `level-${index}`,
			name: `Level ${index}`,
			parentId: index ? `level-${index - 1}` : null,
		}));
		expect(validateDepartmentTree(levels).get("level-7")).toBe(7);
		expect(() =>
			validateDepartmentTree([
				...levels,
				{ id: "level-8", name: "Too deep", parentId: "level-7" },
			]),
		).toThrow();
	});
	it("keeps all mail presets at own scope with independently reviewable actions", () => {
		expect(
			MAIL_ROLE_PRESETS.every((preset) =>
				preset.grants.every(
					(grant) => grant.resource === "mail" && grant.scope === "own",
				),
			),
		).toBe(true);
		expect(MAIL_ROLE_PRESETS[0]?.actions).toEqual(["read"]);
		expect(MAIL_ROLE_PRESETS[1]?.actions).not.toContain("download");
		expect(MAIL_ROLE_PRESETS[2]?.actions).toContain("download");
		expect(
			MAIL_ROLE_PRESETS.every((preset) => !preset.actions.includes("share")),
		).toBe(true);
		const grants = MAIL_ROLE_PRESETS[2]?.grants ?? [];
		expect(sameMailGrants([...grants].reverse(), grants)).toBe(true);
		expect(
			sameMailGrants(
				[...grants, { resource: "mail", action: "read", scope: "all" }],
				grants,
			),
		).toBe(false);
	});
	it("requires explicit versions, reviewed fingerprints and unassigned installation confirmation", () => {
		expect(
			saveDepartmentInput.safeParse({ name: "Sales", parentId: null }).success,
		).toBe(false);
		expect(
			saveDepartmentInput.parse({
				name: " Sales ",
				parentId: null,
				expectedVersion: null,
			}).name,
		).toBe("Sales");
		const input = {
			templateIds: ["access-mail-reader"],
			fingerprint: "a".repeat(64),
			expectedPolicyVersion: 0,
		};
		expect(applyMailPresetsInput.safeParse(input).success).toBe(false);
		expect(
			applyMailPresetsInput.safeParse({ ...input, confirmUnassigned: false })
				.success,
		).toBe(false);
		expect(
			applyMailPresetsInput.safeParse({
				...input,
				confirmUnassigned: true,
				userIds: ["existing-user"],
			}).success,
		).toBe(false);
		expect(
			applyMailPresetsInput.safeParse({ ...input, confirmUnassigned: true })
				.success,
		).toBe(true);
	});
});
