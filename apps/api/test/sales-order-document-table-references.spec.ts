import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import {
	shiftSalesOrderDocumentTableReferences,
	shiftSalesOrderDocumentWorkbookTableReferences,
} from "../src/deals/sales-order-document-table-references";

const changes = [{ table: "Items", columns: ["Qty", "A]B"], deleted: false }];

test("selector tokens remain distinct from escaped column names beginning with hash or at sign", () => {
	const changes = [
		{ table: "Items", columns: ["#Data", "@Qty"], deleted: false },
	];
	expect(
		shiftSalesOrderDocumentTableReferences(
			"Items[#Data]+Items['#Data]",
			changes,
		),
	).toBe("Items[#Data]+#REF!");
	expect(
		shiftSalesOrderDocumentTableReferences("Items[@Qty]+Items['@Qty]", changes),
	).toBe("Items[@Qty]+#REF!");
	expect(
		shiftSalesOrderDocumentTableReferences(
			"Items[[#Data],[Qty]]+Items[[#Data],['@Qty]]",
			changes,
		),
	).toBe("Items[[#Data],[Qty]]+#REF!");
	expect(
		shiftSalesOrderDocumentTableReferences("['@Qty]+[@Qty]", changes, "Items"),
	).toBe("#REF!+[@Qty]");
});

test("deleted scalar table fields become error references without rewriting literals or other tables", () => {
	expect(
		shiftSalesOrderDocumentTableReferences(
			'SUM(Items[Qty])+Other[Qty]+Items[Item]+"Items[Qty]"',
			changes,
		),
	).toBe('SUM(#REF!)+Other[Qty]+Items[Item]+"Items[Qty]"');
	expect(
		shiftSalesOrderDocumentTableReferences(
			"Items[[#Data],[qty]]+[@Qty]",
			changes,
			"Items",
		),
	).toBe("#REF!+#REF!");
	expect(shiftSalesOrderDocumentTableReferences("Items[A']B]", changes)).toBe(
		"#REF!",
	);
	expect(shiftSalesOrderDocumentTableReferences("[@Qty]", changes)).toBe(
		"[@Qty]",
	);
});

test("entire deleted tables invalidate selectors and partial range deletion requires range handling", () => {
	expect(
		shiftSalesOrderDocumentTableReferences("SUM(Items[#All])+Items[Item]", [
			{ ...changes[0]!, deleted: true },
		]),
	).toBe("SUM(#REF!)+#REF!");
	expect(() =>
		shiftSalesOrderDocumentTableReferences("Items[[Item]:[Qty]]", changes),
	).toThrow("原始列顺序");
	expect(() =>
		shiftSalesOrderDocumentTableReferences("Items[[Qty]", changes),
	).toThrow("括号");
});

test("deleted range endpoints clip to surviving ordered columns while interior deletion preserves endpoints", () => {
	const change = {
		table: "Items",
		columns: ["Item", "Qty"],
		deleted: false,
		orderedColumns: ["Item", "Price", "Qty", "Total"],
	};
	expect(
		shiftSalesOrderDocumentTableReferences("SUM(Items[[Item]:[Qty]])", [
			change,
		]),
	).toBe("SUM(Items[[Price]:[Price]])");
	expect(
		shiftSalesOrderDocumentTableReferences("Items[[#Data],[Item]:[Total]]", [
			change,
		]),
	).toBe("Items[[#Data],[Price]:[Total]]");
	expect(
		shiftSalesOrderDocumentTableReferences("Items[[Total]:[Item]]", [change]),
	).toBe("Items[[Total]:[Price]]");
	expect(
		shiftSalesOrderDocumentTableReferences(
			"[[@Item]:[Qty]]",
			[change],
			"Items",
		),
	).toBe("[[@Price]:[Price]]");
	expect(
		shiftSalesOrderDocumentTableReferences("Items[[Price]:[Total]]", [change]),
	).toBe("Items[[Price]:[Total]]");
	expect(
		shiftSalesOrderDocumentTableReferences("Items[[Item]:[Qty]]", [
			{ ...change, columns: ["Item", "Price", "Qty"] },
		]),
	).toBe("#REF!");
	expect(
		shiftSalesOrderDocumentTableReferences("Items[[Item]:[Qty]]", [
			{ ...change, deleted: true },
		]),
	).toBe("#REF!");
});

test("colon within a field name is not a range and escaped endpoint names remain valid", () => {
	expect(
		shiftSalesOrderDocumentTableReferences("Items[A:B]", [
			{ table: "Items", columns: ["A:B"], deleted: false },
		]),
	).toBe("#REF!");
	expect(
		shiftSalesOrderDocumentTableReferences("Items[[Item]:[Qty]]", [
			{
				table: "Items",
				columns: ["Item", "Qty"],
				deleted: false,
				orderedColumns: ["Item", "A]B", "Qty"],
			},
		]),
	).toBe("Items[[A']B]:[A']B]]");
});

test("actual workbook formulas use original table context across sheets and discard cached results", async () => {
	const source = new ExcelJS.Workbook();
	const sheet = source.addWorksheet("PI");
	sheet.getCell("B5").value = { formula: "[@Qty]*2", result: 10 };
	sheet.getCell("D1").value = {
		formula: "SUM(Items[[Item]:[Qty]])",
		result: 5,
	};
	source.addWorksheet("Summary").getCell("A1").value = {
		formula: "SUM(Items[Qty])",
		result: 5,
	};
	const bytes = await source.xlsx.writeBuffer();
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(bytes);
	shiftSalesOrderDocumentWorkbookTableReferences(
		workbook,
		[
			{
				table: "Items",
				columns: ["Qty"],
				orderedColumns: ["Item", "Price", "Qty"],
				deleted: false,
			},
		],
		[
			{
				sheet: "PI",
				table: "Items",
				firstRow: 4,
				lastRow: 7,
				firstColumn: 2,
				lastColumn: 3,
			},
		],
	);
	const output = new ExcelJS.Workbook();
	await output.xlsx.load(await workbook.xlsx.writeBuffer());
	expect(output.getWorksheet("PI")?.getCell("B5").formula).toBe("#REF!*2");
	expect(output.getWorksheet("PI")?.getCell("D1").formula).toBe(
		"SUM(Items[[Item]:[Price]])",
	);
	expect(output.getWorksheet("Summary")?.getCell("A1").formula).toBe(
		"SUM(#REF!)",
	);
	expect(output.getWorksheet("PI")?.getCell("B5").result).toBeUndefined();
	expect(source.getWorksheet("PI")?.getCell("B5").result).toBe(10);
});
