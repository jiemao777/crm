import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { utils, write } from "xlsx";
import { parseExcelQuotation } from "../src/quotations/excel-quotation";
import { exportExcelQuotation } from "../src/quotations/excel-quotation-export";

const sample = () =>
	readFile(
		new URL(
			"../../../docs/plan/historical-quotation-samples/ingcho-quotation.xlsx",
			import.meta.url,
		),
	);
async function quote(name: string, bytes: Buffer) {
	const draft = await parseExcelQuotation(name, bytes);
	return {
		currency: draft.currency ?? "USD",
		incoterm: draft.incoterm,
		quotationDate: draft.quotationDate,
		number: draft.originalQuoteNumber,
		items: draft.items.map((i) => ({
			...i,
			location: { sheetName: i.sheetName, rowIndex: i.rowIndex },
		})),
	};
}

test("旧版 Excel 可导入和手动映射，导出模板提示 PDF", async () => {
	const book = utils.book_new();
	utils.book_append_sheet(
		book,
		utils.aoa_to_sheet([
			["瓶子", "件数", "报价"],
			["油醋瓶", 4, 2.25],
		]),
		"报价",
	);
	const bytes = write(book, { type: "buffer", bookType: "biff8" });
	expect((await parseExcelQuotation("bottle.xls", bytes)).items).toHaveLength(
		0,
	);
	const draft = await parseExcelQuotation("bottle.xls", bytes, {
		sheetName: "报价",
		headerRow: 1,
		columns: { productName: "A", quantity: "B", unitPrice: "C" },
	});
	expect(draft.items[0]).toMatchObject({
		productName: "油醋瓶",
		rowIndex: 2,
		lineTotal: "9",
	});
	await expect(
		exportExcelQuotation("bottle.xls", bytes, await quote("bottle.xls", bytes)),
	).rejects.toThrow("PDF");
});
test("模板包含文本框时拒绝原样导出", async () => {
	const zip = await JSZip.loadAsync(await sample());
	const path = "xl/drawings/drawing1.xml";
	const drawing = await zip.file(path)!.async("string");
	const added = drawing.replace(
		/<\/(\w+:)?wsDr>/,
		(_, p = "") =>
			`<${p}absoluteAnchor><${p}pos x="0" y="0"/><${p}ext cx="40000" cy="20000"/><${p}sp><${p}nvSpPr><${p}cNvPr id="99" name="Text Box"/><${p}cNvSpPr txBox="1"/></${p}nvSpPr><${p}spPr/><${p}txBody><a:bodyPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/><a:p xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:r><a:t>Demo</a:t></a:r></a:p></${p}txBody></${p}sp><${p}clientData/></${p}absoluteAnchor></${p}wsDr>`,
	);
	expect(added).not.toBe(drawing);
	zip.file(path, added);
	const bytes = await zip.generateAsync({ type: "nodebuffer" });
	await expect(
		exportExcelQuotation(
			"bottle.xlsx",
			bytes,
			await quote("bottle.xlsx", bytes),
		),
	).rejects.toThrow("文本框");
}, 30000);
test("删除商品清空原位置并重算小计，分组模板增行提示降级", async () => {
	const bytes = await sample(),
		original = await quote("sample.xlsx", bytes);
	const rest = original.items.slice(1);
	const filled = await exportExcelQuotation("sample.xlsx", bytes, {
		...original,
		items: rest,
	});
	const book = new ExcelJS.Workbook();
	await book.xlsx.load(Uint8Array.from(filled).buffer);
	const s = book.worksheets[0]!;
	expect(s.getCell("F16").value).toBeNull();
	expect(s.getCell("G16").formula).toBe("F16*E16");
	expect(s.getCell("G21").value).toBe(10);
	expect(s.getCell("F22").value).toBe(3);
	await expect(
		exportExcelQuotation("sample.xlsx", bytes, {
			...original,
			items: [...rest, { ...rest[0]!, location: null }],
		}),
	).rejects.toThrow("PDF");
});
test("平面模板增行保留样式、平移公式、按文本写入品名", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("报价");
	sheet.addRow(["品名", "数量", "单价", "金额"]);
	sheet.addRow(["油醋瓶", 2, 3, { formula: "B2*C2", result: 6 }]);
	sheet.getCell("C2").numFmt = "0.00";
	const bytes = Buffer.from(await book.xlsx.writeBuffer());
	const original = await quote("simple.xlsx", bytes);
	const added = {
		...original.items[0]!,
		productName: "=示例",
		quantity: "4",
		location: null,
	};
	const filled = await exportExcelQuotation("simple.xlsx", bytes, {
		...original,
		items: [...original.items, added],
	});
	const result = new ExcelJS.Workbook();
	await result.xlsx.load(Uint8Array.from(filled).buffer);
	const s = result.worksheets[0]!;
	expect(s.getCell("A3").value).toBe("=示例");
	expect(s.getCell("C3").numFmt).toBe("0.00");
	expect(s.getCell("D3").formula).toBe("B3*C3");
	expect(s.getCell("D3").result).toBe(12);
});
test("模板中的手填金额与数量乘单价不一致时保留核对坐标", async () => {
	const book = new ExcelJS.Workbook(),
		sheet = book.addWorksheet("报价");
	sheet.addRow(["品名", "数量", "单价", "金额"]);
	sheet.addRow(["油醋瓶", 4, 2, 9]);
	const bytes = Buffer.from(await book.xlsx.writeBuffer());
	expect(
		(await parseExcelQuotation("sample.xlsx", bytes)).unreconciledTotals,
	).toEqual(["报价!D2"]);
	await expect(
		exportExcelQuotation(
			"sample.xlsx",
			bytes,
			await quote("sample.xlsx", bytes),
		),
	).rejects.toThrow("无法核对");
});
test("读取带命名空间前缀的样品报价，核对产品、一次性费用与合计", async () => {
	const book = utils.book_new();
	const sheet = utils.aoa_to_sheet([
		["QUOTATION NO.", "", "QT-SAMPLE"],
		["DATE", "", "December 1, 2026"],
		[
			"MODEL NO.",
			"NAME",
			"PICTURE",
			"SPECIFICATION",
			"QTY\n(set)",
			"UNIT PRICE\n(USD)",
			"Amount\n(USD)",
		],
		["Custom", "Sample", "", "Glass", 2, 20, 40],
		["One-time mold fee (custom insert)", "", "", "", "", "", 150],
		["Express freight to destination", "", "", "", "", "", 90],
		["TOTAL AMOUNT (USD)", "", "", "", "", "", 280],
	]);
	utils.book_append_sheet(book, sheet, "Quotation");
	const zip = await JSZip.loadAsync(
		write(book, { type: "buffer", bookType: "xlsx" }),
	);
	const path = "xl/workbook.xml";
	const source = await zip.file(path)!.async("string");
	zip.file(
		path,
		source
			.replace(/<(\/?)([\w]+)(?=[\s/>])/g, "<$1x:$2")
			.replace("xmlns=", "xmlns:x="),
	);
	const bytes = await zip.generateAsync({ type: "nodebuffer" });
	const draft = await parseExcelQuotation("sample.xlsx", bytes);
	expect(
		draft.items.map((i) => [i.quantity, i.unitPrice, i.lineTotal]),
	).toEqual([
		["2", "20", "40"],
		["1", "150", "150"],
		["1", "90", "90"],
	]);
	expect(draft.items[0]?.unit).toBe("set");
	expect(draft.groups[0]?.rows).toEqual([4, 5, 6]);
	expect(draft.unreconciledTotals).toEqual([]);
	expect(draft.currency).toBe("USD");
	expect(draft.quotationDate).toBe("2026-12-01");
});
