import { expect, test } from "bun:test";
import { assertCustomerGroupDepth } from "../src/companies/customer-group-depth";

const groups = [
	{ id: "root", parentId: null },
	{ id: "child", parentId: "root" },
	{ id: "grandchild", parentId: "child" },
	{ id: "other", parentId: null },
];

test("customer groups allow a root and two child levels", () => {
	for (const parentId of [null, "root", "child"])
		expect(() =>
			assertCustomerGroupDepth(groups, undefined, parentId),
		).not.toThrow();
	expect(() =>
		assertCustomerGroupDepth(groups, undefined, "grandchild"),
	).toThrow("两级子分组");
});

test("moving a parent checks its descendants and allows lifting a subtree", () => {
	expect(() => assertCustomerGroupDepth(groups, "root", "other")).toThrow(
		"移动后",
	);
	expect(() =>
		assertCustomerGroupDepth(groups, "child", "other"),
	).not.toThrow();
	expect(() => assertCustomerGroupDepth(groups, "child", null)).not.toThrow();
	expect(() =>
		assertCustomerGroupDepth(groups, "grandchild", "other"),
	).not.toThrow();
});

test("group depth rejects self, descendant, cyclic and missing parents", () => {
	expect(() => assertCustomerGroupDepth(groups, "root", "root")).toThrow(
		"循环",
	);
	expect(() => assertCustomerGroupDepth(groups, "root", "grandchild")).toThrow(
		"循环",
	);
	expect(() => assertCustomerGroupDepth(groups, undefined, "missing")).toThrow(
		"不存在",
	);
	expect(() =>
		assertCustomerGroupDepth(
			[
				{ id: "a", parentId: "b" },
				{ id: "b", parentId: "a" },
			],
			undefined,
			"a",
		),
	).toThrow("循环");
});
