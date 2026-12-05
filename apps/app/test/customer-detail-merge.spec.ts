import { describe, expect, test } from "bun:test";
import {
	customerDetailMergeGroups,
	customerMergeKeepId,
} from "@/lib/customer-detail-merge";

describe("customer detail merge scope", () => {
	const groups = [
		{ root: "first", members: [{ id: "a" }, { id: "b" }] },
		{ root: "second", members: [{ id: "c" }, { id: "d" }] },
	];

	test("shows only duplicate groups containing the opened customer", () => {
		expect(customerDetailMergeGroups(groups, "b")).toEqual([groups[0]!]);
		expect(customerDetailMergeGroups(groups, "missing")).toEqual([]);
		expect(groups).toHaveLength(2);
	});

	test("preserves the existing global duplicate search", () => {
		expect(customerDetailMergeGroups(groups)).toBe(groups);
		expect(customerMergeKeepId(groups[0]!.members, "b")).toBe("b");
		expect(customerMergeKeepId(groups[0]!.members)).toBe("a");
	});

	test("retains the opened record even when another radio was previously selected", () => {
		expect(customerMergeKeepId(groups[0]!.members, "a", "b")).toBe("b");
	});

	test("does not retain a disappeared or unrelated record", () => {
		expect(customerMergeKeepId(groups[0]!.members, "a", "c")).toBeUndefined();
		expect(customerMergeKeepId([], undefined, "b")).toBeUndefined();
		expect(customerMergeKeepId(groups[0]!.members, "stale")).toBe("a");
	});
});
