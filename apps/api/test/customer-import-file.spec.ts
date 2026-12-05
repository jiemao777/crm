import { expect, test } from "bun:test";
import { utils, write } from "xlsx";
import {
	customerImportInput,
	customerImportStartInput,
} from "../src/companies/customer-import.contracts";
import { parseCustomerCsv } from "../src/companies/customer-import-csv";
import { parseCustomerImportFile } from "../src/companies/customer-import-file";
import { customerImportHash } from "../src/companies/customer-import-hash";
import { previewCustomerImport } from "../src/companies/customer-import-preview";

function workbook(rows: string[][], type: "xls" | "xlsx") {
	const workbook = utils.book_new();
	utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), "Customers");
	return {
		file: {
			name: `customers.${type}`,
			base64: write(workbook, {
				type: "buffer",
				bookType: type === "xls" ? "biff8" : "xlsx",
				compression: true,
			}).toString("base64"),
		},
	};
}
test("XLS and XLSX preserve public cells, duplicate text, zero-prefixed phones, quotes and line breaks through real preview", async () => {
	for (const type of ["xls", "xlsx"] as const) {
		const source = workbook(
			[
				["Name", "Product", "Phone"],
				["Example, Ltd", 'Line 1\nLine "2"', "001234"],
				["Example, Ltd", "豆制品", "000567"],
			],
			type,
		);
		const parsed = await parseCustomerImportFile(source);
		expect(parsed.headers).toEqual(["Name", "Product", "Phone"]);
		expect(parsed.rows.map((row) => row.values)).toEqual([
			["Example, Ltd", 'Line 1\nLine "2"', "001234"],
			["Example, Ltd", "豆制品", "000567"],
		]);
		const input = customerImportInput.parse({
			...source,
			mapping: [
				{ field: "name", column: 0 },
				{ field: "productInterest", column: 1 },
			],
		});
		const preview = previewCustomerImport(input, parsed);
		expect(preview.valid).toBe(1);
		expect(preview.rows[1]?.errors).toContain(
			"同一客户的公司信息不一致，请统一后重新预览",
		);
		expect(preview.rows[1]?.errors).toContain(
			"同一客户的后续记录需要联系人信息",
		);
		expect(preview.rows[0]?.data?.productInterest).toBe('Line 1\nLine "2"');
		expect(preview.rows[0]?.recordNumber).toBe(2);
		const changed = workbook(
			[
				["Name", "Product", "Phone"],
				["Changed", "Other", "001234"],
			],
			type,
		);
		expect(customerImportHash(input)).not.toBe(
			customerImportHash({ ...input, ...changed }),
		);
	}
});
test("10000 data rows accepted in CSV and both Excel formats; one extra row rejected and start record set accepts full range", async () => {
	const rows = Array.from({ length: 10000 }, (_, index) => [
		`Customer ${index}`,
	]);
	expect(parseCustomerCsv(`Name\n${rows.flat().join("\n")}`).rows).toHaveLength(
		10000,
	);
	for (const type of ["xls", "xlsx"] as const) {
		expect(
			(await parseCustomerImportFile(workbook([["Name"], ...rows], type))).rows,
		).toHaveLength(10000);
		await expect(
			parseCustomerImportFile(
				workbook([["Name"], ...rows, ["Overflow"]], type),
			),
		).rejects.toThrow("10000");
	}
	expect(
		customerImportStartInput.safeParse({
			csv: "Name\nExample",
			mapping: [{ field: "name", column: 0 }],
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: rows.map((_, index) => index + 2),
		}).success,
	).toBe(true);
}, 30000);
test("file and UTF-8 byte boundaries reject forged extensions, encodings, duplicate headers and payload ambiguity", async () => {
	const atLimit = "Name\n" + "A".repeat(4_999_995);
	expect(
		(
			await parseCustomerImportFile({
				file: {
					name: "valid.csv",
					base64: Buffer.from(atLimit).toString("base64"),
				},
			})
		).rows,
	).toHaveLength(1);
	expect(() => parseCustomerCsv(atLimit + "A")).toThrow("5 MB");
	expect(() => parseCustomerCsv("Name\n" + "中".repeat(1_666_666))).toThrow(
		"5 MB",
	);
	for (const source of [
		{ file: { name: "bad.exe", base64: "QQ==" } },
		{ file: { name: "bad.xls", base64: "QQ==" } },
		{ file: { name: "bad.xlsx", base64: "QQ==" } },
		{ file: { name: "bad.csv", base64: "not base64" } },
		{ file: { name: "bad.csv", base64: "//8=" } },
	])
		await expect(parseCustomerImportFile(source)).rejects.toThrow();
	await expect(
		parseCustomerImportFile(
			workbook(
				[
					["Name", "name"],
					["A", "B"],
				],
				"xlsx",
			),
		),
	).rejects.toThrow("表头");
	expect(
		customerImportInput.safeParse({
			csv: "Name\nA",
			...workbook([["Name"], ["B"]], "xls"),
			mapping: [{ field: "name", column: 0 }],
		}).success,
	).toBe(false);
});
test("Excel merged headers and formula cells require explicit conversion instead of silently importing ambiguous values", async () => {
	const book = utils.book_new();
	const sheet = utils.aoa_to_sheet([
		["Name", "Domain"],
		["Example", "example.test"],
	]);
	sheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }];
	utils.book_append_sheet(book, sheet, "Customers");
	const source = () => ({
		file: {
			name: "customers.xlsx",
			base64: write(book, { type: "buffer", bookType: "xlsx" }).toString(
				"base64",
			),
		},
	});
	await expect(parseCustomerImportFile(source())).rejects.toThrow("表头合并");
	delete sheet["!merges"];
	sheet.A2 = { t: "s", v: "Example", f: '"Example"' };
	await expect(parseCustomerImportFile(source())).rejects.toThrow("含公式");
});
