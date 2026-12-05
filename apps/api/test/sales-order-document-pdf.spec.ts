import { afterEach, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import {
	convertSalesOrderDocumentPdf,
	salesOrderPdfConversionReady,
	salesOrderPdfConverterAvailable,
	validateSalesOrderDocumentPdf,
} from "../src/deals/sales-order-document-pdf";

const original = process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
afterEach(() => {
	if (original === undefined)
		delete process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
	else process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH = original;
});

test("PDF structure validation rejects forged headers, empty documents and invalid page dimensions", async () => {
	await expect(
		validateSalesOrderDocumentPdf(Buffer.from("%PDF-1.7\nforged\n%%EOF")),
	).rejects.toThrow();
	const empty = await PDFDocument.create();
	await expect(
		validateSalesOrderDocumentPdf(
			Buffer.from(await empty.save({ addDefaultPage: false })),
		),
	).rejects.toThrow("page count");
	const valid = await PDFDocument.create();
	valid.addPage([595, 842]);
	await validateSalesOrderDocumentPdf(Buffer.from(await valid.save()));
	const invalid = await PDFDocument.create();
	invalid.addPage([0, 842]);
	await expect(
		validateSalesOrderDocumentPdf(Buffer.from(await invalid.save())),
	).rejects.toThrow("page size");
});

test("PDF conversion is optional and rejects missing or relative binaries", async () => {
	for (const path of [
		undefined,
		"",
		"soffice",
		join(tmpdir(), "missing-order-pdf-converter"),
	]) {
		if (path === undefined)
			delete process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
		else process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH = path;
		expect(await salesOrderPdfConverterAvailable()).toBe(false);
		await expect(
			convertSalesOrderDocumentPdf(Buffer.from("not a workbook")),
		).rejects.toThrow("PDF 转换器");
	}
});

test("failed converter process reports failure and removes its private temporary directory", async () => {
	process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH = process.execPath;
	const directories = () =>
		readdir(tmpdir()).then((names) =>
			names.filter((name) => name.startsWith("crm-order-pdf-")).sort(),
		);
	const before = await directories();
	const workbook = new ExcelJS.Workbook();
	workbook.addWorksheet("Owned").getCell("A1").value =
		"Owned converter failure";
	await expect(
		convertSalesOrderDocumentPdf(
			Buffer.from(await workbook.xlsx.writeBuffer()),
		),
	).rejects.toThrow("PDF 转换失败");
	expect(await directories()).toEqual(before);
});

test("an unrelated executable cannot enable PDF capabilities", async () => {
	process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH = process.execPath;
	expect(await salesOrderPdfConverterAvailable()).toBe(true);
	expect(await salesOrderPdfConversionReady()).toBe(false);
	expect(await salesOrderPdfConversionReady()).toBe(false);
	delete process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
	expect(await salesOrderPdfConversionReady()).toBe(false);
});
