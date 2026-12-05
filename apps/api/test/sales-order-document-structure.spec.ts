import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { restructureSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-structure";

const bindings = {
	sheet: "PI",
	cells: { E5: "order.number" },
	items: {
		startRow: 8,
		capacity: 3,
		columns: { A: "description", D: "quantity" },
	},
};

async function fixture() {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("PI");
	sheet.getCell("A1").value = "Heading";
	sheet.mergeCells("A1:C2");
	sheet.getCell("E5").value = "ORDER";
	workbook.definedNames.add("PI!$E$5", "OrderNumber");
	sheet.getCell("E5").font = { bold: true, color: { argb: "FFFF0000" } };
	sheet.getCell("F6").value = { formula: "E5", result: "ORDER" };
	sheet.getCell("G5").border = {
		bottom: { style: "thin", color: { argb: "FF000000" } },
	};
	sheet.getRow(5).height = 24;
	sheet.getColumn(5).width = 20;
	sheet.views = [{ state: "frozen", xSplit: 2, ySplit: 2, zoomScale: 80 }];
	sheet.pageSetup.printArea = "A1:F12";
	sheet.pageSetup.printTitlesRow = "1:2";
	sheet.pageSetup.printTitlesColumn = "A:B";
	sheet.getRow(8).addPageBreak();
	sheet.getCell("E5").dataValidation = { type: "custom", formulae: ['E5<>""'] };
	sheet.addConditionalFormatting({
		ref: "E5:E6",
		rules: [
			{
				type: "expression",
				priority: 1,
				formulae: ["E5>0"],
				style: { font: { bold: true } },
			},
		],
	});
	const imageId = workbook.addImage({
		base64:
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4QAAAABJRU5ErkJggg==",
		extension: "png",
	});
	sheet.addImage(imageId, "E5:G7");
	workbook.addWorksheet("Summary").getCell("A1").value = {
		formula: "PI!E5",
		result: "ORDER",
	};
	const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
	const archive = await JSZip.loadAsync(bytes);
	const xml = await archive.file("xl/worksheets/sheet1.xml")?.async("string");
	if (!xml) throw new Error("Missing worksheet");
	archive.file(
		"xl/worksheets/sheet1.xml",
		xml.replace(
			"</worksheet>",
			'<colBreaks count="1" manualBreakCount="1"><brk id="5" min="0" max="1048575" man="1"/></colBreaks></worksheet>',
		),
	);
	return archive.generateAsync({ type: "nodebuffer" });
}

test("row and column insertion moves actual cells, merges, bindings, freeze and print metadata together", async () => {
	const bytes = await fixture();
	const operations = [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 2, count: 2 },
		{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 2, count: 1 },
	];
	const result = await restructureSalesOrderDocumentTemplate(
		bytes,
		bindings,
		operations,
	);
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(result.content).buffer);
	const sheet = workbook.getWorksheet("PI");
	expect(sheet?.getCell("F7").value).toBe("ORDER");
	expect(sheet?.getCell("F7").font.bold).toBe(true);
	expect(sheet?.getCell("H7").border.bottom?.style).toBe("thin");
	expect(sheet?.getRow(7).height).toBe(24);
	expect(sheet?.getColumn(6).width).toBe(20);
	expect(workbook.definedNames.getRanges("OrderNumber").ranges).toEqual([
		"PI!$F$7",
	]);
	expect(sheet?.getCell("F7").dataValidation.formulae).toEqual(['F7<>""']);
	expect(Reflect.get(sheet ?? {}, "conditionalFormattings")).toMatchObject([
		{ ref: "F7:F8", rules: [{ formulae: ["F7>0"] }] },
	]);
	expect(sheet?.getImages()[0]?.range.tl).toMatchObject({
		nativeRow: 6,
		nativeCol: 5,
	});
	expect(sheet?.getImages()[0]?.range.br).toMatchObject({
		nativeRow: 9,
		nativeCol: 8,
	});
	expect(sheet?.model.merges).toEqual(["A1:D4"]);
	expect(sheet?.getCell("D4").master.address).toBe("A1");
	expect(sheet?.getCell("A1").value).toBe("Heading");
	expect(sheet?.getCell("G8").formula).toBe("F7");
	expect(workbook.getWorksheet("Summary")?.getCell("A1").formula).toBe("PI!F7");
	expect(sheet?.views[0]).toMatchObject({
		state: "frozen",
		xSplit: 3,
		ySplit: 4,
		topLeftCell: "D5",
		zoomScale: 80,
	});
	expect(sheet?.pageSetup.printArea).toBe("A1:G14");
	expect(sheet?.pageSetup.printTitlesRow).toBe("1:4");
	expect(sheet?.pageSetup.printTitlesColumn).toBe("A:C");
	expect(result.bindings).toEqual({
		sheet: "PI",
		cells: { F7: "order.number" },
		items: {
			startRow: 10,
			capacity: 3,
			columns: { A: "description", E: "quantity" },
		},
	});
	const archive = await JSZip.loadAsync(result.content);
	const originalArchive = await JSZip.loadAsync(bytes);
	expect(
		(await archive.file("xl/media/image1.png")?.async("nodebuffer"))?.equals(
			(await originalArchive
				.file("xl/media/image1.png")
				?.async("nodebuffer")) ?? Buffer.alloc(0),
		),
	).toBe(true);
	const xml = await archive.file("xl/worksheets/sheet1.xml")?.async("string");
	expect(xml).toContain('<brk id="10"');
	expect(xml).toContain('<brk id="6"');
	const original = new ExcelJS.Workbook();
	await original.xlsx.load(Uint8Array.from(bytes).buffer);
	expect(original.getWorksheet("PI")?.getCell("E5").value).toBe("ORDER");
	expect(original.getWorksheet("PI")?.model.merges).toEqual(["A1:C2"]);
	expect(
		(
			await restructureSalesOrderDocumentTemplate(bytes, bindings, operations)
		).content.equals(result.content),
	).toBe(true);
});

test("deleting the first column preserves surviving rows and deleting inside merges shrinks the range", async () => {
	const result = await restructureSalesOrderDocumentTemplate(
		await fixture(),
		bindings,
		[
			{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 1, count: 1 },
			{ sheet: "PI", axis: "ROW", action: "DELETE", position: 2, count: 1 },
		],
	);
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(result.content).buffer);
	expect(workbook.getWorksheet("PI")?.getCell("D4").value).toBe("ORDER");
	expect(workbook.getWorksheet("PI")?.model.merges).toEqual(["A1:B1"]);
	expect(result.bindings).toEqual({
		sheet: "PI",
		cells: { D4: "order.number" },
		items: { startRow: 7, capacity: 3, columns: { C: "quantity" } },
	});
	expect(result.removed).toEqual([
		{ operation: 0, address: "A8:A10", field: "description" },
	]);
});

test("structural edits reject hidden or absent sheets and out of bounds edits without changing the source", async () => {
	const bytes = await fixture();
	await expect(
		restructureSalesOrderDocumentTemplate(bytes, bindings, [
			{
				sheet: "missing",
				axis: "ROW",
				action: "INSERT",
				position: 1,
				count: 1,
			},
		]),
	).rejects.toThrow("不可见");
	await expect(
		restructureSalesOrderDocumentTemplate(bytes, bindings, [
			{
				sheet: "PI",
				axis: "COLUMN",
				action: "INSERT",
				position: 16384,
				count: 2,
			},
		]),
	).rejects.toThrow("修改无效");
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(bytes).buffer);
	const summary = workbook.getWorksheet("Summary");
	if (!summary) throw new Error("Missing worksheet");
	summary.state = "hidden";
	await expect(
		restructureSalesOrderDocumentTemplate(
			Buffer.from(await workbook.xlsx.writeBuffer()),
			bindings,
			[
				{
					sheet: "Summary",
					axis: "ROW",
					action: "INSERT",
					position: 1,
					count: 1,
				},
			],
		),
	).rejects.toThrow("不可见");
	const deleted = await restructureSalesOrderDocumentTemplate(bytes, bindings, [
		{ sheet: "PI", axis: "ROW", action: "DELETE", position: 5, count: 1 },
	]);
	const archive = await JSZip.loadAsync(deleted.content);
	expect(await archive.file("xl/workbook.xml")?.async("string")).toContain(
		'<definedName name="OrderNumber">PI!#REF!</definedName>',
	);
});
