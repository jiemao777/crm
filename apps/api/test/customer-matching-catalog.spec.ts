import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import countryRegions from "../../../packages/db/src/customer-country-regions.json";
import { customerMatchingCatalog } from "../src/companies/customer-matching.catalog";
import { customerMatchingSaveInput } from "../src/companies/customer-matching.contracts";
import products from "../src/companies/customer-matching-products.json";
import sizeSearch from "../src/companies/customer-matching-size-search.json";
import sizeObservations from "./fixtures/okki-customer-matching-size-search.json";

test("company size search directory preserves the observed source query outcomes", () => {
	const options = customerMatchingCatalog().COMPANY_SIZE;
	expect(sizeSearch.sourceSha256).toBe(
		createHash("sha256").update(JSON.stringify(sizeObservations)).digest("hex"),
	);
	expect(sizeSearch.observedQueries).toBe(147);
	expect(sizeSearch.labels).toEqual(options.map((option) => option.label));
	const observed = new Map(
		sizeObservations.queries.map((row) => [row.search, row]),
	);
	expect(observed.size).toBe(147);
	for (const label of sizeSearch.labels)
		for (let start = 0; start < label.length; start++)
			for (let end = start + 1; end <= label.length; end++)
				expect(observed.has(label.slice(start, end))).toBe(true);
	for (const row of sizeObservations.queries) {
		expect(row.selected).toBe(0);
		if (row.nodes.length === options.length) {
			expect(row.nodes).toEqual(sizeSearch.labels);
			continue;
		}
		const matchingLabels: string[] = options
			.filter((option) => option.searchTerms.includes(row.search))
			.map((option) => option.label);
		expect(matchingLabels).toEqual(row.nodes);
	}
	for (const option of options)
		for (const term of option.searchTerms)
			expect(observed.get(term)?.nodes).toContain(option.label);
});

test("country directory preserves complete ancestor paths and accepts every leaf without accepting groups", () => {
	const nodes = customerMatchingCatalog().COUNTRY;
	const byId = new Map(nodes.map((node) => [node.value, node]));
	expect(byId.size).toBe(nodes.length);
	const leaves = nodes.filter((node) => node.selectable);
	expect(leaves).toHaveLength(250);
	expect(leaves.map((node) => node.value).sort()).toEqual(
		[
			...countryRegions.countries.map((country) => country.iso2),
			"TW",
			"XK",
		].sort(),
	);
	expect(
		customerMatchingSaveInput.safeParse({
			section: "COUNTRY",
			version: 0,
			values: leaves.map((node) => node.value),
		}).success,
	).toBe(true);
	for (const node of nodes) {
		const seen = new Set<string>();
		let current: typeof node | undefined = node;
		while (current) {
			expect(seen.has(current.value)).toBe(false);
			seen.add(current.value);
			if (!current.parentId) break;
			expect(byId.has(current.parentId)).toBe(true);
			current = byId.get(current.parentId);
		}
		if (!node.selectable)
			expect(
				customerMatchingSaveInput.safeParse({
					section: "COUNTRY",
					version: 0,
					values: [node.value],
				}).success,
			).toBe(false);
	}
	const path = (key: string) => {
		const labels: string[] = [];
		let node = byId.get(key);
		while (node) {
			labels.unshift(node.label);
			node = node.parentId ? byId.get(node.parentId) : undefined;
		}
		return labels;
	};
	expect(path("CN")).toEqual(["亚洲", "东亚", "中国"]);
	expect(path("US")).toEqual(["美洲", "北美地区", "美国"]);
	expect(path("BR")).toEqual(["美洲", "南美洲", "巴西"]);
	expect(path("XK")).toEqual(["欧洲", "东欧", "科索沃"]);
	expect(byId.get("TW")?.keywords).toEqual(
		expect.arrayContaining(["TW", "taiwan"]),
	);
});

test("product directory preserves the complete observed hierarchy and accepts leaves without groups", () => {
	const nodes = customerMatchingCatalog().PRODUCT;
	const byId = new Map(nodes.map((node) => [node.value, node]));
	const groups = nodes.filter((node) => !node.selectable);
	const leaves = nodes.filter((node) => node.selectable);
	const roots = nodes.filter((node) => !node.parentId);
	expect(products.completeExpansion).toBe(true);
	expect(products.sourceSha256).toBe(
		"9677a775e4190f512132853e072901c7cf595accc5c32313fb830f53460a20df",
	);
	expect(nodes).toHaveLength(11305);
	expect(roots).toHaveLength(54);
	expect(leaves).toHaveLength(10048);
	expect(products.leafCount).toBe(leaves.length);
	expect(byId.size).toBe(nodes.length);
	for (const node of nodes) {
		const seen = new Set<string>();
		let current: typeof node | undefined = node;
		while (current) {
			expect(seen.has(current.value)).toBe(false);
			seen.add(current.value);
			if (!current.parentId) break;
			expect(byId.has(current.parentId)).toBe(true);
			current = byId.get(current.parentId);
		}
	}
	for (const label of ["矿物和冶金", "汽车、摩托车", "仪器仪表"])
		expect(roots.filter((node) => node.label === label)).toHaveLength(2);
	const clothing = roots.find((node) => node.label === "服装");
	expect(clothing).toBeDefined();
	const clothingLeaves = leaves.filter((node) => {
		let current = node;
		while (current.parentId) {
			current = byId.get(current.parentId)!;
			if (current.value === clothing?.value) return true;
		}
		return false;
	});
	expect(clothingLeaves).toHaveLength(559);
	expect(
		customerMatchingSaveInput.safeParse({
			section: "PRODUCT",
			version: 0,
			values: leaves.map((node) => node.value),
		}).success,
	).toBe(true);
	const invalid = customerMatchingSaveInput.safeParse({
		section: "PRODUCT",
		version: 0,
		values: groups.map((node) => node.value),
	});
	expect(invalid.success).toBe(false);
	if (!invalid.success)
		expect(invalid.error.issues).toHaveLength(groups.length);
});
