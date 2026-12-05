import { expect, test } from "bun:test";
import type { z } from "zod";
import {
	companyCreateInput,
	companyUpdateArgs,
} from "../src/companies/companies.contracts";
import { customerCompanyHistoryChanges } from "../src/companies/customer-history";

test("customer inputs distinguish omission and clearing and validate complete category identities", () => {
	const values = ["32", "2/190001525", "2/190001524", "1"];
	expect(
		companyCreateInput.parse({
			name: "Fixture",
			mainProductCategoryIds: values,
		}).mainProductCategoryIds,
	).toEqual(values);
	expect(
		companyCreateInput.parse({ name: "Fixture" }).mainProductCategoryIds,
	).toBeUndefined();
	expect(
		companyUpdateArgs.parse({ id: "fixture", data: {} }).data
			.mainProductCategoryIds,
	).toBeUndefined();
	expect(
		companyUpdateArgs.parse({
			id: "fixture",
			data: { mainProductCategoryIds: [] },
		}).data.mainProductCategoryIds,
	).toEqual([]);
	for (const value of [
		null,
		"32",
		["unknown"],
		["豆制品"],
		["32", "32"],
		["2__RC_CASCADER_SPLIT__190001524"],
		Array(20_001).fill("32"),
	])
		expect(
			companyUpdateArgs.safeParse({
				id: "fixture",
				data: { mainProductCategoryIds: value },
			}).success,
		).toBe(false);
});

test("category history retains independent identities and readable snapshots with matching cardinality", () => {
	const change: z.infer<typeof customerCompanyHistoryChanges>[number] = {
		field: "mainProductCategoryIds",
		before: [],
		after: ["2/190001524", "2/190001525"],
		beforeProductPaths: [],
		afterProductPaths: ["食品及饮料 / 豆制品", "食品及饮料 / 豆制品"],
	};
	expect(customerCompanyHistoryChanges.parse([change])).toEqual([change]);
	for (const modified of [
		{ ...change, afterProductPaths: [] },
		{ ...change, beforeProductPaths: undefined },
		{ ...change, after: null },
		{ ...change, field: "name", before: "before", after: "after" },
	])
		expect(customerCompanyHistoryChanges.safeParse([modified]).success).toBe(
			false,
		);
	expect(
		customerCompanyHistoryChanges.safeParse([
			{ field: "name", before: "before", after: "after" },
		]).success,
	).toBe(true);
});
