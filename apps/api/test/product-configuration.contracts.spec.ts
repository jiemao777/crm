import { expect, test } from "bun:test";
import {
	productGroupDefinition,
	productSpecificationDefinition,
} from "../src/products/product-configuration.contracts";

test("product group visibility preserves distinct department, member and role principals", () => {
	const group = productGroupDefinition.parse({
		name: "  采血管  ",
		parentId: "parent",
		visibility: {
			mode: "restricted",
			principals: [
				{ kind: "department", id: "same-id" },
				{ kind: "member", id: "same-id" },
				{ kind: "role", id: "sales" },
			],
		},
	});
	expect(group.name).toBe("采血管");
	expect(group.parentId).toBe("parent");
	expect(group.visibility.mode).toBe("restricted");
	expect(
		productGroupDefinition.parse({
			name: "所有产品线",
			visibility: { mode: "all" },
		}).parentId,
	).toBeNull();
	for (const visibility of [
		{ mode: "restricted", principals: [] },
		{
			mode: "restricted",
			principals: [
				{ kind: "role", id: "sales" },
				{ kind: "role", id: " sales " },
			],
		},
		{ mode: "all", principals: [{ kind: "role", id: "sales" }] },
	])
		expect(
			productGroupDefinition.safeParse({ name: "Product group", visibility })
				.success,
		).toBe(false);
	expect(
		productGroupDefinition.safeParse({
			name: "Product group",
			visibility: { mode: "all" },
			organizationId: "other",
		}).success,
	).toBe(false);
});

test("product specification retains value order and rejects empty or duplicate values", () => {
	const specification = productSpecificationDefinition.parse({
		name: " 电脑颜色 ",
		groupId: "computer",
		values: [" 红色 ", "蓝色"],
	});
	expect(specification.name).toBe("电脑颜色");
	expect(specification.values).toEqual(["红色", "蓝色"]);
	expect(specification.groupId).toBe("computer");
	for (const values of [[], [" "], ["红色", " 红色 "]])
		expect(
			productSpecificationDefinition.safeParse({ name: "颜色", values })
				.success,
		).toBe(false);
	expect(
		productSpecificationDefinition.safeParse({ name: "\0", values: ["红色"] })
			.success,
	).toBe(false);
});
