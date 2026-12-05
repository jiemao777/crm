import { describe, expect, it } from "bun:test";
import { customerImportInput } from "../src/companies/customer-import.contracts";
import { parseCustomerCsv } from "../src/companies/customer-import-csv";

describe("customer CSV import boundaries", () => {
	it("reads BOM, quoted commas, escaped quotes and multiline cells without evaluating spreadsheet content", () => {
		const result = parseCustomerCsv(
			'\uFEFFName,Note\r\n"Example, Ltd","Line 1\nLine ""2"""\r\nFormula,=1+1\r\n',
		);
		expect(result.headers).toEqual(["Name", "Note"]);
		expect(result.rows.map((row) => row.values)).toEqual([
			["Example, Ltd", 'Line 1\nLine "2"'],
			["Formula", "=1+1"],
		]);
	});
	it("rejects malformed quoting and ambiguous headers", () => {
		for (const text of [
			'Name\n"Open',
			'Name\n"Closed"tail',
			"Name,name\nA,B",
			",Name\nA,B",
		])
			expect(() => parseCustomerCsv(text)).toThrow();
	});
	it("bounds rows and requires an unambiguous customer-name mapping", () => {
		expect(() =>
			parseCustomerCsv(`Name\n${"Example\n".repeat(10001)}`),
		).toThrow("10000");
		expect(
			customerImportInput.safeParse({
				csv: "Name\nExample",
				mapping: [{ column: 0, field: "domain" }],
			}).success,
		).toBe(false);
		expect(
			customerImportInput.safeParse({
				csv: "Name\nExample",
				mapping: [
					{ column: 0, field: "name" },
					{ column: 0, field: "domain" },
				],
			}).success,
		).toBe(false);
	});
});
