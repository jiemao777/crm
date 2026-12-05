import { expect, test } from "bun:test";
import { filterOptionsByName, toggleSelection } from "../lib/option-selection";

const options = [
	{ id: "t1", name: "重点客户" },
	{ id: "t2", name: "VIP" },
	{ id: "t3", name: "重点-东南亚" },
];

test("an empty query keeps every option in order", () => {
	expect(filterOptionsByName(options, "")).toEqual(options);
	expect(filterOptionsByName(options, "   ")).toEqual(options);
});

test("search is case-insensitive and matches inside names", () => {
	expect(filterOptionsByName(options, "vip").map((item) => item.id)).toEqual([
		"t2",
	]);
	expect(filterOptionsByName(options, "重点").map((item) => item.id)).toEqual([
		"t1",
		"t3",
	]);
	expect(filterOptionsByName(options, "不存在")).toEqual([]);
});

test("toggling adds once and removing drops only that option", () => {
	expect(toggleSelection([], "t1", true)).toEqual(["t1"]);
	expect(toggleSelection(["t1"], "t1", true)).toEqual(["t1"]);
	expect(toggleSelection(["t1", "t2"], "t1", false)).toEqual(["t2"]);
	expect(toggleSelection(["t1"], "t2", false)).toEqual(["t1"]);
});
