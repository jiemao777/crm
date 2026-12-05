import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { applySalesOrderDocumentPrintSettings } from "../src/deals/sales-order-document-print";
import { restructureSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-structure";
import { editSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-template-edit";

async function fixture() {
	const book = new ExcelJS.Workbook();
	book.addWorksheet("PI").getCell("A1").value = "Order";
	const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
	const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
	zip.file(
		"xl/worksheets/sheet1.xml",
		xml.replace(
			"</worksheet>",
			'<rowBreaks count="2" manualBreakCount="1"><brk id="8" min="2" max="4" man="1" pt="1"/><brk id="12" min="0" max="16383" man="0"/></rowBreaks></worksheet>',
		),
	);
	return zip.generateAsync({ type: "nodebuffer" });
}
const bindings = { sheet: "PI", cells: { A1: "order.number" } };

test("ordinary edits and print exports count manual page breaks from flags rather than collection size", async () => {
	const source = await fixture();
	const edited = await editSalesOrderDocumentTemplate(source, bindings, [
		{ sheet: "PI", address: "A2", value: "Edited" },
	]);
	const printed = await applySalesOrderDocumentPrintSettings(edited, bindings, [
		{ sheet: "PI", paperSize: "A4" },
	]);
	for (const bytes of [edited, printed]) {
		const xml = await (await JSZip.loadAsync(bytes))
			.file("xl/worksheets/sheet1.xml")!
			.async("string");
		expect(xml).toContain('count="2" manualBreakCount="1"');
		expect(xml).toContain('id="12" min="0" max="16383" man="0"');
	}
});

test("actual partial row page spans expand with inserted columns and preserve flags and full spans", async () => {
	const source = await fixture();
	const result = await restructureSalesOrderDocumentTemplate(source, bindings, [
		{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 4, count: 2 },
	]);
	const xml = await (await JSZip.loadAsync(result.content))
		.file("xl/worksheets/sheet1.xml")!
		.async("string");
	expect(xml).toContain('id="8" min="2" max="6" man="1" pt="1"');
	expect(xml).toContain('id="12" min="0" max="16383" man="0"');
	expect(xml).toContain('count="2" manualBreakCount="1"');
	expect(
		await (await JSZip.loadAsync(source))
			.file("xl/worksheets/sheet1.xml")!
			.async("string"),
	).toContain('min="2" max="4"');
});

test("deleted partial spans clip surviving columns or disappear entirely", async () => {
	const source = await fixture();
	const clipped = await restructureSalesOrderDocumentTemplate(
		source,
		bindings,
		[{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 3, count: 2 }],
	);
	expect(
		await (await JSZip.loadAsync(clipped.content))
			.file("xl/worksheets/sheet1.xml")!
			.async("string"),
	).toContain('id="8" min="2" max="2"');
	const removed = await restructureSalesOrderDocumentTemplate(
		source,
		bindings,
		[{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 3, count: 3 }],
	);
	const xml = await (await JSZip.loadAsync(removed.content))
		.file("xl/worksheets/sheet1.xml")!
		.async("string");
	expect(xml).not.toContain('id="8"');
	expect(xml).toContain('id="12"');
	expect(xml).toContain('count="1" manualBreakCount="0"');
});
