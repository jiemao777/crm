import { expect, it } from "bun:test";
import { parseCustomerCsv } from "../src/companies/customer-import-csv";
import { customerImportErrorCsv } from "../src/companies/customer-import-report";

it("exports quoted original values and extra cells with unique report headers", () => {
	const csv = customerImportErrorCsv(
		["Record", "Errors"],
		[
			{
				recordNumber: 3,
				rawValues: ['Example, "Ltd"', "Line\nTwo", "extra"],
				errors: ["Bad row"],
			},
		],
	);
	const report = parseCustomerCsv(csv);
	expect(report.headers).toEqual([
		"Record (2)",
		"Record",
		"Errors",
		"Extra column 3",
		"Errors (2)",
	]);
	expect(report.rows[0]?.values).toEqual([
		"3",
		'Example, "Ltd"',
		"Line\nTwo",
		"extra",
		"Bad row",
	]);
});

it("quotes formula-like cells as text in the error report", () => {
	const csv = customerImportErrorCsv(
		["Name"],
		[{ recordNumber: 2, rawValues: [" =1+1"], errors: ["@error"] }],
	);
	const report = parseCustomerCsv(csv);
	expect(report.rows[0]?.values).toEqual(["2", "' =1+1", "'@error"]);
});
