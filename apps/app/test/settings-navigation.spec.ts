import { describe, expect, test } from "bun:test";
import {
	COLLAPSED_KEY,
	filterGroups,
	readCollapsed,
	type SettingsNavigationGroup,
	writeCollapsed,
} from "@crm/ui/components/settings-navigation";

const groups: SettingsNavigationGroup[] = [
	{
		id: "basic",
		label: "基础管理",
		items: [
			{ id: "roles", label: "角色权限", node: null },
			{ id: "general", label: "常规", node: null },
		],
	},
	{
		id: "sales",
		label: "销售管理",
		items: [
			{ id: "fields", label: "自定义字段", node: null },
			{ id: "customers", label: "客户设置", node: null },
		],
	},
	{
		id: "data",
		label: "数据管理",
		items: [{ id: "export", label: "客户导出", node: null }],
	},
];

describe("filterGroups", () => {
	test("keeps every group when the query is blank", () => {
		expect(filterGroups(groups, "").length).toBe(3);
		expect(filterGroups(groups, "   ").length).toBe(3);
	});

	test("keeps only matching items and drops emptied groups", () => {
		const visible = filterGroups(groups, "客户");
		expect(visible.map((group) => group.id)).toEqual(["sales", "data"]);
		expect(visible[0]?.items.map((item) => item.id)).toEqual(["customers"]);
		expect(visible[1]?.items.map((item) => item.id)).toEqual(["export"]);
	});

	test("matches case-insensitively and ignores surrounding spaces", () => {
		const visible = filterGroups(groups, "  常规 ");
		expect(visible.map((group) => group.id)).toEqual(["basic"]);
		expect(visible[0]?.items.map((item) => item.id)).toEqual(["general"]);
	});

	test("returns nothing when no label matches", () => {
		expect(filterGroups(groups, "不存在")).toEqual([]);
	});

	test("does not mutate the source groups", () => {
		filterGroups(groups, "角色");
		expect(groups[0]?.items.length).toBe(2);
		expect(groups[1]?.items.length).toBe(2);
	});
});

describe("collapsed state", () => {
	test("reads the stored flag", () => {
		expect(readCollapsed({ getItem: () => "1", setItem: () => {} })).toBe(true);
		expect(readCollapsed({ getItem: () => "0", setItem: () => {} })).toBe(
			false,
		);
		expect(readCollapsed({ getItem: () => null, setItem: () => {} })).toBe(
			false,
		);
	});

	test("writes the flag", () => {
		const written: Array<[string, string]> = [];
		const storage = {
			getItem: () => null,
			setItem: (key: string, value: string) => written.push([key, value]),
		};
		writeCollapsed(true, storage);
		writeCollapsed(false, storage);
		expect(written).toEqual([
			[COLLAPSED_KEY, "1"],
			[COLLAPSED_KEY, "0"],
		]);
	});

	test("survives storage that throws", () => {
		const throwing = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
		};
		expect(readCollapsed(throwing)).toBe(false);
		expect(() => writeCollapsed(true, throwing)).not.toThrow();
		expect(readCollapsed(null)).toBe(false);
		expect(() => writeCollapsed(true, null)).not.toThrow();
	});
});
