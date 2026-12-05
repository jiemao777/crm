import { expect, test } from "bun:test";
import {
	type CustomerProductCatalogSnapshot,
	type CustomerProductCategory,
	createCustomerProductCatalog,
	customerProductCategoryValue,
	resolveCustomerProductSelection,
	validateCustomerProductCatalogSnapshot,
	validateCustomerProductCategories,
} from "../src/customer-product-catalog";
import source from "./fixtures/customer-product-identity-source.json";

const nodes: CustomerProductCategory[] = source.nodes;

test("path search matches ancestor labels, preserves duplicate leaf identities and keeps misses empty", () => {
	const catalog = createCustomerProductCatalog(nodes);
	for (const query of ["豆制品", "食品及饮料"])
		expect(catalog.searchLeaves(query).map((item) => item.value)).toEqual([
			"2/190001524",
			"2/190001525",
		]);
	expect(catalog.searchLeaves("库存").map((item) => item.value)).toEqual([
		"32",
	]);
	for (const query of ["", "nongye", "grain", "zzzz_nomatch"])
		expect(catalog.searchLeaves(query)).toEqual([]);
	const result = catalog.searchLeaves("豆制品");
	result[0]?.path.push("mutated");
	expect(catalog.searchLeaves("豆制品")[0]?.path).toEqual([
		"食品及饮料",
		"豆制品",
	]);
});

test("search returns the first fifty matching leaf paths in catalog order", () => {
	const synthetic: CustomerProductCategory[] = Array.from(
		{ length: 60 },
		(_, index) => ({
			value: String(1000 + index),
			sourcePathKey: String(1000 + index),
			parentId: null,
			leaf: true,
			label: `Synthetic match ${index}`,
		}),
	);
	const result =
		createCustomerProductCatalog(synthetic).searchLeaves("Synthetic match");
	expect(result).toHaveLength(50);
	expect(result.map((item) => item.value)).toEqual(
		synthetic.slice(0, 50).map((item) => item.value),
	);
});

test("publication metadata rejects partial, wrong-source and inconsistent directories", () => {
	const syntheticRoots: CustomerProductCategory[] = Array.from(
		{ length: 53 },
		(_, index) => ({
			value: String(1000 + index),
			sourcePathKey: String(1000 + index),
			parentId: null,
			leaf: true,
			label: `Synthetic root ${index}`,
		}),
	);
	const all = [...nodes, ...syntheticRoots];
	const snapshot: CustomerProductCatalogSnapshot = {
		source: source.source,
		surface: "unsubmitted-customer-create-draft",
		captureVersion: 2,
		completeExpansion: true,
		observedAt: source.observedAt,
		sourceSha256: "a".repeat(64),
		rootCount: 55,
		nodeCount: all.length,
		leafCount: all.filter((node) => node.leaf).length,
		nodes: all,
	};
	expect(() => validateCustomerProductCatalogSnapshot(snapshot)).not.toThrow();
	for (const change of [
		{ completeExpansion: false },
		{ captureVersion: 1 },
		{ source: "https://crm.xiaoman.cn/crm/customer/config/matching" },
		{ sourceSha256: "unverified" },
		{ observedAt: "invalid" },
		{ rootCount: 54 },
		{ nodeCount: all.length - 1 },
		{ leafCount: 0 },
		{ nodes: nodes },
	])
		expect(() =>
			validateCustomerProductCatalogSnapshot({ ...snapshot, ...change }),
		).toThrow("snapshot");
});

test("import paths reject the observed ambiguous duplicate instead of choosing its first identity", () => {
	const catalog = createCustomerProductCatalog(nodes);
	expect(
		catalog
			.resolvePaths([["过剩库存"], ["食品及饮料"]])
			.map((item) => item.value),
	).toEqual(["32", "2"]);
	expect(() => catalog.resolvePaths([["食品及饮料", "豆制品"]])).toThrow(
		"ambiguous",
	);
	expect(() => catalog.resolvePaths([["豆制品"]])).toThrow("Unknown");
	expect(() => catalog.resolvePaths([["过剩库存"], ["过剩库存"]])).toThrow(
		"duplicate",
	);
	expect(
		catalog
			.resolveSelection(["2/190001524", "2/190001525"])
			.map((item) => item.value),
	).toEqual(["2/190001524", "2/190001525"]);
	const result = catalog.resolveSelection(["2/190001524"]);
	result[0]?.path.push("mutated");
	expect(catalog.resolveSelection(["2/190001524"])[0]?.path).toEqual([
		"食品及饮料",
		"豆制品",
	]);
});

test("selection resolution preserves same-label identities, parent selections and input order", () => {
	expect(
		resolveCustomerProductSelection(nodes, [
			"32",
			"2",
			"2/190001525",
			"2/190001524",
		]),
	).toEqual([
		{ value: "32", label: "过剩库存", path: ["过剩库存"] },
		{ value: "2", label: "食品及饮料", path: ["食品及饮料"] },
		{ value: "2/190001525", label: "豆制品", path: ["食品及饮料", "豆制品"] },
		{ value: "2/190001524", label: "豆制品", path: ["食品及饮料", "豆制品"] },
	]);
	expect(resolveCustomerProductSelection(nodes, [])).toEqual([]);
	for (const values of [["2", "2"], ["missing"], ["豆制品"]])
		expect(() => resolveCustomerProductSelection(nodes, values)).toThrow(
			"selection",
		);
});

test("observed same-label selections keep separate public path identities and the root-level leaf", () => {
	expect(() => validateCustomerProductCategories(nodes)).not.toThrow();
	const duplicates = nodes.filter((node) => node.label === "豆制品");
	expect(duplicates).toHaveLength(2);
	expect(new Set(duplicates.map((node) => node.value)).size).toBe(2);
	for (const node of duplicates)
		expect(customerProductCategoryValue(node.sourcePathKey)).toBe(node.value);
	expect(nodes.find((node) => node.label === "过剩库存")).toMatchObject({
		parentId: null,
		leaf: true,
	});
});

test("catalog rejects duplicate identities instead of merging same-label choices", () => {
	const duplicate = nodes[1];
	if (!duplicate) throw new Error("Missing observed duplicate-label fixture");
	expect(() =>
		validateCustomerProductCategories([...nodes, { ...duplicate }]),
	).toThrow("duplicate");
});

test("catalog rejects missing parents, changed source paths and mismatched leaf declarations", () => {
	expect(() => validateCustomerProductCategories(nodes.slice(1))).toThrow(
		"missing parent",
	);
	expect(() =>
		validateCustomerProductCategories(
			nodes.map((node, index) =>
				index === 1 ? { ...node, parentId: null } : node,
			),
		),
	).toThrow("source path");
	expect(() =>
		validateCustomerProductCategories(
			nodes.map((node) =>
				node.label === "过剩库存" ? { ...node, leaf: false } : node,
			),
		),
	).toThrow("leaf");
});

test("source path conversion accepts hierarchy keys and rejects partial or executable text", () => {
	expect(customerProductCategoryValue("1__RC_CASCADER_SPLIT__2")).toBe("1/2");
	for (const key of [
		"",
		"1/2",
		"1__RC_CASCADER_SPLIT__",
		"javascript:1",
		"1\n",
	])
		expect(() => customerProductCategoryValue(key)).toThrow("source path");
});
