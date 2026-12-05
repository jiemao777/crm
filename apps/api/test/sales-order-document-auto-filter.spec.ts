import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { shiftSalesOrderDocumentAutoFilter } from "../src/deals/sales-order-document-auto-filter";
import { restructureSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-structure";

test("object and mixed filter endpoints normalize and shift or disappear with deleted ranges", () => {
	const operation = {
		sheet: "PI",
		axis: "COLUMN",
		action: "INSERT",
		position: 2,
		count: 2,
	} as const;
	expect(
		shiftSalesOrderDocumentAutoFilter(
			{ from: { row: 4, column: 2 }, to: "D8" },
			"PI",
			operation,
			["PI"],
		),
	).toBe("D4:F8");
	expect(
		shiftSalesOrderDocumentAutoFilter(
			{ from: "B4", to: { row: 8, column: 4 } },
			"PI",
			{ ...operation, action: "DELETE", count: 3 },
			["PI"],
		),
	).toBeUndefined();
	expect(
		shiftSalesOrderDocumentAutoFilter(undefined, "PI", operation, ["PI"]),
	).toBeUndefined();
});

test("actual filter XML expands across inserted cells and clips after deletions", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("PI");
	sheet.getCell("A1").value = "Order";
	sheet.autoFilter = { from: { row: 4, column: 2 }, to: "D8" };
	const source = Buffer.from(await workbook.xlsx.writeBuffer());
	const bindings = { sheet: "PI", cells: { A1: "order.number" } };
	const result = await restructureSalesOrderDocumentTemplate(source, bindings, [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 6, count: 2 },
		{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 2, count: 1 },
	]);
	const output = new ExcelJS.Workbook();
	await output.xlsx.load(Uint8Array.from(result.content).buffer);
	expect(output.getWorksheet("PI")?.autoFilter).toBe("B4:C10");
	expect(
		await (await JSZip.loadAsync(result.content))
			.file("xl/worksheets/sheet1.xml")!
			.async("string"),
	).toContain('autoFilter ref="B4:C10"');
	expect(
		await (await JSZip.loadAsync(source))
			.file("xl/worksheets/sheet1.xml")!
			.async("string"),
	).toContain('autoFilter ref="B4:D8"');
});
