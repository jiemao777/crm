import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { restructureSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-structure";

const bindings = { sheet: "PI", cells: { A1: "order.number" } };

test("actual special column deletions invalidate escaped fields while preserving the table data selector", async () => {
	const source = new ExcelJS.Workbook();
	const sheet = source.addWorksheet("PI");
	sheet.getCell("A1").value = "Order";
	sheet.addTable({
		name: "Items",
		ref: "B4",
		headerRow: true,
		columns: [{ name: "#Data" }, { name: "@Qty" }, { name: "Safe" }],
		rows: [[1, 2, 3]],
	});
	sheet.getCell("F1").value = { formula: "SUM(Items[#Data])", result: 6 };
	sheet.getCell("G1").value = { formula: "Items['#Data]", result: 1 };
	sheet.getCell("H1").value = { formula: "Items['@Qty]", result: 2 };
	const result = await restructureSalesOrderDocumentTemplate(
		Buffer.from(await source.xlsx.writeBuffer()),
		bindings,
		[
			{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 2, count: 1 },
			{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 2, count: 1 },
		],
	);
	const output = new ExcelJS.Workbook();
	await output.xlsx.load(Uint8Array.from(result.content).buffer);
	expect(output.getWorksheet("PI")!.getCell("D1").formula).toBe(
		"SUM(Items[#Data])",
	);
	expect(output.getWorksheet("PI")!.getCell("E1").formula).toBe("#REF!");
	expect(output.getWorksheet("PI")!.getCell("F1").formula).toBe("#REF!");
	expect(Reflect.get(output.getWorksheet("PI")!.model, "tables")).toMatchObject(
		[{ columns: [{ name: "Safe" }] }],
	);
});

test("deleting a real table column updates cells, table definitions, structured formulas and defined names", async () => {
	const source = new ExcelJS.Workbook();
	await source.xlsx.load(Uint8Array.from(await fixture()).buffer);
	source.getWorksheet("PI")!.getCell("F1").value = {
		formula: "SUM(Items[[Item]:[Qty]])",
		result: 5,
	};
	source.getWorksheet("PI")!.getCell("F2").dataValidation = {
		type: "custom",
		formulae: ["SUM(Items[Qty])>0"],
	};
	source.getWorksheet("PI")!.addConditionalFormatting({
		ref: "F2:F3",
		rules: [
			{
				type: "expression",
				priority: 1,
				formulae: ["SUM(Items[[Item]:[Qty]])>0"],
			},
			{
				type: "colorScale",
				priority: 2,
				cfvo: [
					{ type: "formula", value: 0 },
					{ type: "num", value: 10 },
				],
				color: [{ argb: "FFFF0000" }, { argb: "FF00FF00" }],
			},
		],
	});
	source.addWorksheet("Summary").getCell("A1").value = {
		formula: "SUM(Items[Qty])",
		result: 5,
	};
	const archive = await JSZip.loadAsync(await source.xlsx.writeBuffer());
	const sheetXml = await archive
		.file("xl/worksheets/sheet1.xml")!
		.async("string");
	archive.file(
		"xl/worksheets/sheet1.xml",
		sheetXml.replace(
			'type="formula" val="0"',
			'type="formula" val="SUM(Items[Qty])+F1"',
		),
	);
	const xml = await archive.file("xl/workbook.xml")!.async("string");
	archive.file(
		"xl/workbook.xml",
		xml.replace(
			"<calcPr",
			'<definedNames><definedName name="Quantity">SUM(Items[Qty])</definedName></definedNames><calcPr',
		),
	);
	const bytes = await archive.generateAsync({ type: "nodebuffer" });
	const result = await restructureSalesOrderDocumentTemplate(bytes, bindings, [
		{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 3, count: 1 },
	]);
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(result.content).buffer);
	expect(
		Reflect.get(workbook.getWorksheet("PI")!.model, "tables"),
	).toMatchObject([{ tableRef: "B4:B7", columns: [{ name: "Item" }] }]);
	expect(workbook.getWorksheet("PI")!.getCell("D1").formula).toBe("SUM(#REF!)");
	expect(workbook.getWorksheet("PI")!.getCell("E1").formula).toBe(
		"SUM(Items[[Item]:[Item]])",
	);
	expect(workbook.getWorksheet("Summary")!.getCell("A1").formula).toBe(
		"SUM(#REF!)",
	);
	expect(
		workbook.getWorksheet("PI")!.getCell("E2").dataValidation.formulae,
	).toEqual(["SUM(#REF!)>0"]);
	expect(
		Reflect.get(workbook.getWorksheet("PI")!.model, "conditionalFormattings"),
	).toMatchObject([
		{
			ref: "E2:E3",
			rules: [
				{ formulae: ["SUM(Items[[Item]:[Item]])>0"] },
				{ cfvo: [{ type: "formula" }, { type: "num", value: 10 }] },
			],
		},
	]);
	const output = await JSZip.loadAsync(result.content);
	expect(
		await output.file("xl/worksheets/sheet1.xml")!.async("string"),
	).toContain('type="formula" val="SUM(#REF!)+E1"');
	expect(await output.file("xl/workbook.xml")!.async("string")).toContain(
		'name="Quantity">SUM(#REF!)',
	);
	expect(await archive.file("xl/workbook.xml")!.async("string")).toContain(
		"SUM(Items[Qty])",
	);
});

test("deleting all table columns removes table parts and invalidates its formulas", async () => {
	const result = await restructureSalesOrderDocumentTemplate(
		await fixture(),
		bindings,
		[{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 2, count: 2 }],
	);
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(result.content).buffer);
	expect(Reflect.get(workbook.getWorksheet("PI")!.model, "tables")).toEqual([]);
	expect(workbook.getWorksheet("PI")!.getCell("C1").formula).toBe("SUM(#REF!)");
	const archive = await JSZip.loadAsync(result.content);
	expect(
		Object.keys(archive.files).filter((name) =>
			/^xl\/tables\/table\d+\.xml$/.test(name),
		),
	).toEqual([]);
});

async function fixture() {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("PI");
	sheet.getCell("A1").value = "ORDER";
	sheet.addTable({
		name: "Items",
		ref: "B4",
		headerRow: true,
		totalsRow: true,
		columns: [{ name: "Item" }, { name: "Qty", totalsRowFunction: "sum" }],
		rows: [
			["One", 2],
			["Two", 3],
		],
	});
	sheet.getCell("E1").value = { formula: "SUM(Items[Qty])", result: 5 };
	return Buffer.from(await workbook.xlsx.writeBuffer());
}

test("partial table header deletion rejects the entire operation batch without changing source bytes", async () => {
	const bytes = await fixture();
	const original = Buffer.from(bytes);
	for (const operation of [
		{ sheet: "PI", axis: "ROW", action: "DELETE", position: 4, count: 1 },
		{ sheet: "PI", axis: "ROW", action: "DELETE", position: 3, count: 3 },
	] as const) {
		await expect(
			restructureSalesOrderDocumentTemplate(bytes, bindings, [operation]),
		).rejects.toThrow("删除 Excel 表格标题行尚需进一步验证");
		expect(bytes.equals(original)).toBe(true);
	}
	await expect(
		restructureSalesOrderDocumentTemplate(bytes, bindings, [
			{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 3, count: 1 },
			{ sheet: "PI", axis: "ROW", action: "DELETE", position: 4, count: 1 },
		]),
	).rejects.toThrow("删除 Excel 表格标题行尚需进一步验证");
	expect(bytes.equals(original)).toBe(true);
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(bytes).buffer);
	const sheet = workbook.getWorksheet("PI");
	if (!sheet) throw new Error("Source worksheet missing");
	expect(sheet.getCell("B4").value).toBe("Item");
	expect(sheet.getCell("B5").value).toBe("One");
	expect(Reflect.get(sheet.model, "tables")).toMatchObject([
		{
			tableRef: "B4:C7",
			headerRow: true,
			columns: [{ name: "Item" }, { name: "Qty" }],
		},
	]);
});

test("deleting every table row removes table parts and invalidates structured references", async () => {
	const result = await restructureSalesOrderDocumentTemplate(
		await fixture(),
		bindings,
		[{ sheet: "PI", axis: "ROW", action: "DELETE", position: 4, count: 4 }],
	);
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(result.content).buffer);
	const sheet = workbook.getWorksheet("PI");
	if (!sheet) throw new Error("Output worksheet missing");
	expect(Reflect.get(sheet.model, "tables")).toEqual([]);
	expect(sheet.getCell("E1").formula).toBe("SUM(#REF!)");
	expect(sheet.getCell("A1").value).toBe("ORDER");
	const archive = await JSZip.loadAsync(result.content);
	expect(
		Object.keys(archive.files).filter((name) =>
			/^xl\/tables\/table\d+\.xml$/.test(name),
		),
	).toEqual([]);
	const worksheetXml = archive.file("xl/worksheets/sheet1.xml");
	if (!worksheetXml) throw new Error("Output worksheet XML missing");
	expect(await worksheetXml.async("string")).not.toContain("<tablePart ");
});

test("actual table columns and headers expand together and a later row insertion preserves totals", async () => {
	const bytes = await fixture();
	const result = await restructureSalesOrderDocumentTemplate(bytes, bindings, [
		{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 3, count: 2 },
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 6, count: 1 },
	]);
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(result.content).buffer);
	const sheet = workbook.getWorksheet("PI");
	expect(Reflect.get(sheet?.model ?? {}, "tables")).toMatchObject([
		{
			name: "Items",
			tableRef: "B4:E8",
			autoFilterRef: "B4:E7",
			totalsRow: true,
			columns: [
				{ name: "Item" },
				{ name: "Column1" },
				{ name: "Column2" },
				{ name: "Qty", totalsRowFunction: "sum" },
			],
		},
	]);
	expect(sheet?.getCell("C4").value).toBe("Column1");
	expect(sheet?.getCell("D4").value).toBe("Column2");
	expect(sheet?.getCell("E4").value).toBe("Qty");
	expect(sheet?.getCell("E5").value).toBe(2);
	expect(sheet?.getCell("E7").value).toBe(3);
	expect(sheet?.getCell("G1").formula).toBe("SUM(Items[Qty])");
	expect(sheet?.getCell("G1").result).toBeUndefined();
	const archive = await JSZip.loadAsync(result.content);
	const xml = await archive.file("xl/tables/table1.xml")?.async("string");
	expect(xml).toContain('ref="B4:E8"');
	expect(xml).toContain('tableColumns count="4"');
	const original = new ExcelJS.Workbook();
	await original.xlsx.load(Uint8Array.from(bytes).buffer);
	expect(
		Reflect.get(original.worksheets[0]?.model ?? {}, "tables"),
	).toMatchObject([
		{ tableRef: "B4:C7", columns: [{ name: "Item" }, { name: "Qty" }] },
	]);
});

test("moving a table as a whole updates its range and deleting its totals row clears the totals flag", async () => {
	const result = await restructureSalesOrderDocumentTemplate(
		await fixture(),
		bindings,
		[
			{ sheet: "PI", axis: "ROW", action: "INSERT", position: 4, count: 2 },
			{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 2, count: 1 },
			{ sheet: "PI", axis: "ROW", action: "DELETE", position: 9, count: 1 },
		],
	);
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(result.content).buffer);
	expect(
		Reflect.get(workbook.worksheets[0]?.model ?? {}, "tables"),
	).toMatchObject([
		{
			tableRef: "C6:D8",
			autoFilterRef: "C6:D8",
			headerRow: true,
			totalsRow: false,
		},
	]);
	expect(workbook.worksheets[0]?.getCell("C6").value).toBe("Item");
	expect(workbook.worksheets[0]?.getCell("D8").value).toBe(3);
});

test("new default column names avoid existing case insensitive names", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("PI");
	sheet.addTable({
		name: "Items",
		ref: "B4",
		headerRow: true,
		columns: [{ name: "column1" }, { name: "Column2" }],
		rows: [[1, 2]],
	});
	const result = await restructureSalesOrderDocumentTemplate(
		Buffer.from(await workbook.xlsx.writeBuffer()),
		bindings,
		[{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 3, count: 2 }],
	);
	const output = new ExcelJS.Workbook();
	await output.xlsx.load(Uint8Array.from(result.content).buffer);
	expect(
		Reflect.get(output.worksheets[0]?.model ?? {}, "tables"),
	).toMatchObject([
		{
			columns: [
				{ name: "column1" },
				{ name: "Column3" },
				{ name: "Column4" },
				{ name: "Column2" },
			],
		},
	]);
});
