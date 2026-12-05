import { describe, expect, test } from "bun:test";
import { productCategoryCatalog } from "../src/products/product-categories.contracts";

test("template identity rejects duplicate trimmed field names", () => {
	expect(
		productCategoryCatalog.safeParse([
			{
				id: "wheat",
				name: "Wheat",
				parentId: null,
				attributeNames: ["Style", " Style "],
			},
		]).success,
	).toBe(false);
	expect(
		productCategoryCatalog.safeParse([
			{
				id: "wheat",
				name: "Wheat",
				parentId: null,
				attributeNames: ["Style", "Texture"],
			},
		]).success,
	).toBe(true);
});

test("category choice definitions preserve observed single-select options and reject inconsistent definitions", () => {
	const node = {
		id: "wheat",
		name: "Wheat",
		parentId: null,
		attributeNames: ["Cultivation Type"],
		attributeChoices: [
			{
				name: "Cultivation Type",
				options: ["Other", "Common", "GMO", "Organic"],
			},
		],
	};
	expect(productCategoryCatalog.parse([node])[0]?.attributeChoices).toEqual(
		node.attributeChoices,
	);
	for (const attributeChoices of [
		[{ name: "Unknown", options: ["Organic"] }],
		[{ name: "Cultivation Type", options: ["Organic", " Organic "] }],
		[{ name: "Cultivation Type", options: [] }],
		[...node.attributeChoices, ...node.attributeChoices],
	])
		expect(
			productCategoryCatalog.safeParse([{ ...node, attributeChoices }]).success,
		).toBe(false);
});

const root = {
	id: "agriculture",
	name: "Agriculture (农业)",
	parentId: null,
	attributeNames: [],
};
const grain = {
	id: "grain",
	name: "Grain (谷物)",
	parentId: root.id,
	attributeNames: [],
};
const wheat = {
	id: "wheat",
	name: "Wheat (小麦)",
	parentId: grain.id,
	attributeNames: [
		"Model Number",
		"Brand Name",
		"Place of Origin",
		"Certification",
		"Cultivation Type",
		"Style",
		"Texture",
		"Freezing Process",
		"Drying Process",
		"Type",
	],
};

describe("product category catalog", () => {
	test("accepts observed hierarchy and preserves attribute order independent of node order", () => {
		expect(productCategoryCatalog.parse([wheat, root, grain])).toEqual([
			wheat,
			root,
			grain,
		]);
		expect(productCategoryCatalog.parse([])).toEqual([]);
	});
	test("rejects duplicate identities, missing parents and direct or indirect cycles", () => {
		for (const nodes of [
			[root, root],
			[wheat, root],
			[{ ...root, parentId: root.id }],
			[{ ...root, parentId: wheat.id }, grain, wheat],
		])
			expect(productCategoryCatalog.safeParse(nodes).success).toBe(false);
	});
	test("rejects malformed labels and injected catalog fields", () => {
		for (const nodes of [
			[{ ...root, name: " " }],
			[{ ...root, id: "\0" }],
			[{ ...root, attributeNames: [""] }],
			[{ ...root, attributeNames: ["x\0"] }],
			[{ ...root, organizationId: "other" }],
		])
			expect(productCategoryCatalog.safeParse(nodes).success).toBe(false);
	});
});
