import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { applySalesOrderDocumentPrintSettings } from "../src/deals/sales-order-document-print";
import { restructureSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-structure";
import { preserveSalesOrderDocumentTableMetadata } from "../src/deals/sales-order-document-table-metadata";
import { editSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-template-edit";

test("new columns do not inherit formulas from deleted columns with reused names", async () => {
	const book = new ExcelJS.Workbook();
	book.addWorksheet("PI").addTable({
		name: "Items",
		ref: "A3",
		columns: [{ name: "SKU" }, { name: "Column1" }, { name: "Amount" }],
		rows: [["A", 2, 4]],
	});
	const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
	const path = "xl/tables/table1.xml";
	const xml = (await zip.file(path)!.async("string")).replace(
		/<tableColumn id="2"[^>]*\/>/,
		'<tableColumn id="2" name="Column1"><calculatedColumnFormula>123</calculatedColumnFormula></tableColumn>',
	);
	zip.file(path, xml);
	const result = await restructureSalesOrderDocumentTemplate(
		await zip.generateAsync({ type: "nodebuffer" }),
		{ sheet: "PI", cells: { E1: "order.number" } },
		[
			{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 2, count: 1 },
			{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 2, count: 1 },
		],
	);
	const output = await JSZip.loadAsync(result.content);
	const moved = await output.file(path)!.async("string");
	expect(moved).toContain('name="Column1"');
	expect(moved).not.toContain("calculatedColumnFormula");
});

test("cell and print edits retain calculated columns and filter criteria", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("PI");
	sheet.addTable({
		name: "Items",
		ref: "A3",
		headerRow: true,
		columns: [{ name: "Quantity" }, { name: "Amount" }],
		rows: [
			[2, 4],
			[3, 6],
		],
	});
	const archive = await JSZip.loadAsync(await workbook.xlsx.writeBuffer());
	const path = "xl/tables/table1.xml";
	const original = await archive.file(path)!.async("string");
	const xml = original
		.replace(
			/<tableColumn id="2"[^>]*\/>/,
			'<tableColumn id="2" name="Amount"><calculatedColumnFormula>Items[@Quantity]*2</calculatedColumnFormula></tableColumn>',
		)
		.replace(
			/<autoFilter\b[^>]*>[\s\S]*?<\/autoFilter>/,
			'<autoFilter ref="A3:B5"><filterColumn colId="0"><customFilters><customFilter operator="greaterThan" val="1"/></customFilters></filterColumn></autoFilter>',
		);
	expect(xml).toContain("calculatedColumnFormula");
	expect(xml).toContain("customFilters");
	archive.file(path, xml);
	const source = await archive.generateAsync({ type: "nodebuffer" });
	const bindings = { sheet: "PI", cells: { D1: "order.number" } };
	const edited = await editSalesOrderDocumentTemplate(source, bindings, [
		{ sheet: "PI", address: "D2", value: "Changed" },
	]);
	const printed = await applySalesOrderDocumentPrintSettings(edited, bindings, [
		{ sheet: "PI", paperSize: "A4" },
	]);
	for (const bytes of [edited, printed]) {
		const output = await JSZip.loadAsync(bytes);
		expect(await output.file(path)!.async("string")).toBe(xml);
	}
	expect(await archive.file(path)!.async("string")).toBe(xml);
});

test("table preservation matches names and keeps generated IDs and paths", async () => {
	const source = new JSZip();
	source.file(
		"xl/tables/table7.xml",
		'<table id="7" name="Items" ref="A1:B2"><extLst/></table>',
	);
	const output = new JSZip();
	output.file(
		"xl/tables/table1.xml",
		'<table id="1" name="Items" ref="A1:B2"/>',
	);
	await preserveSalesOrderDocumentTableMetadata(
		output,
		await source.generateAsync({ type: "nodebuffer" }),
	);
	expect(await output.file("xl/tables/table1.xml")!.async("string")).toBe(
		'<table id="1" name="Items" ref="A1:B2"><extLst/></table>',
	);
	expect(output.file("xl/tables/table7.xml")).toBeNull();
	output.file(
		"xl/tables/table1.xml",
		'<table id="1" name="Items" ref="A1:B3"/>',
	);
	await expect(
		preserveSalesOrderDocumentTableMetadata(
			output,
			await source.generateAsync({ type: "nodebuffer" }),
		),
	).rejects.toThrow("range changed");
});

test("structure changes preserve formulas filters and sorting with new column positions", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("PI");
	sheet.addTable({
		name: "Items",
		ref: "A3",
		columns: [{ name: "SKU" }, { name: "Qty" }, { name: "Amount" }],
		rows: [
			["A", 2, 4],
			["B", 3, 6],
		],
	});
	const zip = await JSZip.loadAsync(await workbook.xlsx.writeBuffer());
	const path = "xl/tables/table1.xml";
	const original = await zip.file(path)!.async("string");
	const xml = original
		.replace(
			/<tableColumn id="3"[^>]*\/>/,
			'<tableColumn id="3" name="Amount"><calculatedColumnFormula>[@Qty]*$B$4</calculatedColumnFormula></tableColumn>',
		)
		.replace(
			/<autoFilter\b[^>]*>[\s\S]*?<\/autoFilter>/,
			'<autoFilter ref="A3:C5"><filterColumn colId="0"><filters><filter val="A"/></filters></filterColumn><filterColumn colId="1"><filters><filter val="2"/></filters></filterColumn></autoFilter><sortState ref="A4:C5"><sortCondition ref="C4:C5" descending="1"/></sortState>',
		);
	zip.file(path, xml);
	const source = await zip.generateAsync({ type: "nodebuffer" });
	const result = await restructureSalesOrderDocumentTemplate(
		source,
		{ sheet: "PI", cells: { E1: "order.number" } },
		[
			{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 2, count: 1 },
			{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 2 },
			{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 1, count: 1 },
		],
	);
	const output = await JSZip.loadAsync(result.content);
	const moved = await output.file(path)!.async("string");
	expect(moved).toContain('ref="A5:C7"');
	expect(moved).toContain(
		"<calculatedColumnFormula>[@Qty]*$B$6</calculatedColumnFormula>",
	);
	expect(moved).toContain(
		'<filterColumn colId="1"><filters><filter val="2"></filter>',
	);
	expect(moved).not.toContain('val="A"');
	expect(moved).toContain('<sortCondition ref="C6:C7" descending="1">');
	expect(moved).toContain('name="Column1"');
	const edited = await editSalesOrderDocumentTemplate(
		result.content,
		result.bindings,
		[{ sheet: "PI", address: "E2", value: "After" }],
	);
	expect(
		await (await JSZip.loadAsync(edited)).file(path)!.async("string"),
	).toBe(moved);
	expect(await zip.file(path)!.async("string")).toBe(xml);
});

test("deleted tables invalidate calculation metadata on other worksheets", async () => {
	const book = new ExcelJS.Workbook();
	book.addWorksheet("PI").addTable({
		name: "Items",
		ref: "A3",
		columns: [{ name: "Qty" }, { name: "Amount" }],
		rows: [[2, 4]],
	});
	book.addWorksheet("Summary").addTable({
		name: "Summary",
		ref: "A1",
		columns: [{ name: "Total" }],
		rows: [[4]],
	});
	const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
	const path = "xl/tables/table2.xml";
	const xml = (await zip.file(path)!.async("string")).replace(
		/<tableColumn id="1"[^>]*\/>/,
		'<tableColumn id="1" name="Total"><calculatedColumnFormula>SUM(Items[Qty])+PI!$B$4</calculatedColumnFormula></tableColumn>',
	);
	zip.file(path, xml);
	const source = await zip.generateAsync({ type: "nodebuffer" });
	const result = await restructureSalesOrderDocumentTemplate(
		source,
		{ sheet: "Summary", cells: { D1: "order.number" } },
		[{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 1, count: 2 }],
	);
	const output = await JSZip.loadAsync(result.content);
	const parts = Object.keys(output.files).filter((entry) =>
		/^xl\/tables\/[^/]+\.xml$/.test(entry),
	);
	expect(parts).toHaveLength(1);
	const summary = await output.file(parts[0]!)!.async("string");
	expect(summary).toContain('name="Summary"');
	expect(summary).toContain(
		"<calculatedColumnFormula>SUM(#REF!)+PI!#REF!</calculatedColumnFormula>",
	);
	expect(summary).toContain('id="1"');
});
