import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { quotationMailWorkbook } from "../src/google/quotation-mail-document";

test("quotation workbook preserves long Unicode details as text without formulas or external links", async () => {
	const notes = `${"中文长备注".repeat(100)}=HYPERLINK("https://example.test")`;
	const specification = `${"完整规格".repeat(30)}😀`;
	const content = await quotationMailWorkbook({
		quoteNumber: "报价编号".repeat(20),
		version: 2,
		issuer: "Own issuer",
		customer: "真实客户",
		inquiry: "Owned inquiry",
		currency: "USD",
		incoterm: "FOB",
		originPort: "上海",
		destinationPort: "Seattle",
		paymentTerms: "30%",
		leadTimeDays: 0,
		validUntil: "2026-12-31",
		notes,
		subtotal: "31.25",
		total: "31.25",
		items: [
			{
				productName: "Owned product",
				sku: "=1+1",
				specification,
				quantity: "2.500",
				unit: "完整单位说明",
				unitPrice: "12.50",
				lineTotal: "31.25",
			},
		],
	});
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(new Uint8Array(content).buffer);
	const sheet = workbook.worksheets[0];
	if (!sheet) throw new Error("Quotation worksheet missing");
	const all: unknown[] = [];
	const descriptions: string[] = [];
	const units: string[] = [];
	sheet.eachRow((row) => {
		row.eachCell((cell) => {
			if (!cell.isMerged || cell.master.address === cell.address)
				all.push(cell.value);
		});
		if (typeof row.getCell(2).value === "string")
			descriptions.push(row.getCell(2).text);
		if (typeof row.getCell(4).value === "string")
			units.push(row.getCell(4).text);
	});
	const strings = all.filter(
		(value): value is string => typeof value === "string",
	);
	expect(strings.join("")).toContain(notes);
	expect(descriptions.join("")).toContain(specification);
	expect(descriptions.join("")).toContain("SKU: =1+1");
	expect(units.join("")).toContain("完整单位说明");
	expect(
		all.filter(
			(value) =>
				typeof value === "object" && value !== null && "formula" in value,
		),
	).toHaveLength(0);
	expect(all).toContain(2.5);
	expect(all).toContain(12.5);
	expect(all).toContain(31.25);
	expect(sheet.pageSetup.fitToWidth).toBe(1);
	expect(sheet.pageSetup.printArea).toBe(`A1:F${sheet.rowCount}`);
	const zip = await JSZip.loadAsync(content);
	expect(
		Object.keys(zip.files).some((path) => path.startsWith("xl/externalLinks/")),
	).toBe(false);
});
