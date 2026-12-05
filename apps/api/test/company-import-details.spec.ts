import { expect, test } from "bun:test";
import { companyUpdateArgs } from "../src/companies/companies.contracts";
import { previewCustomerImport } from "../src/companies/customer-import-preview";

test("company import details preserve formatted numbers and multiline addresses and allow independent clearing", () => {
	const result = previewCustomerImport({
		csv: 'Name,Short,Number,Address\nFixture,Short,000123,"First\nSecond"',
		mapping: [
			{ field: "name", column: 0 },
			{ field: "shortName", column: 1 },
			{ field: "customerNumber", column: 2 },
			{ field: "address", column: 3 },
		],
	});
	expect(result.valid).toBe(1);
	expect(result.rows[0]?.data).toMatchObject({
		shortName: "Short",
		customerNumber: "000123",
		address: "First\nSecond",
	});
	expect(
		companyUpdateArgs.parse({
			id: "fixture",
			data: { shortName: "", customerNumber: "", address: "" },
		}).data,
	).toEqual({ shortName: "", customerNumber: "", address: "" });
	expect(
		companyUpdateArgs.safeParse({
			id: "fixture",
			data: { customerNumber: "x".repeat(101) },
		}).success,
	).toBe(false);
});
