import { expect, test } from "bun:test";
import { customerPoolGroupScope } from "../src/companies/customer-pool-group-scope";

test("group rule scope includes two descendant levels and excludes siblings", () => {
	const groups = [
		{ id: "root", parentId: null },
		{ id: "child", parentId: "root" },
		{ id: "leaf", parentId: "child" },
		{ id: "other", parentId: null },
	];
	expect(customerPoolGroupScope(groups, "root")).toEqual({
		customerGroups: { some: { groupId: { in: ["root", "child", "leaf"] } } },
	});
	expect(customerPoolGroupScope(groups, "child")).toEqual({
		customerGroups: { some: { groupId: { in: ["child", "leaf"] } } },
	});
	expect(customerPoolGroupScope(groups, null)).toEqual({
		customerGroups: { none: {} },
	});
	expect(() => customerPoolGroupScope(groups, "missing")).toThrow("重新配置");
});

test("invalid hierarchy never silently becomes an unrestricted rule scope", () => {
	expect(() =>
		customerPoolGroupScope(
			[
				{ id: "a", parentId: "b" },
				{ id: "b", parentId: "a" },
			],
			"a",
		),
	).toThrow();
	expect(() =>
		customerPoolGroupScope(
			[
				{ id: "a", parentId: null },
				{ id: "b", parentId: "a" },
				{ id: "c", parentId: "b" },
				{ id: "d", parentId: "c" },
			],
			"a",
		),
	).toThrow();
});
