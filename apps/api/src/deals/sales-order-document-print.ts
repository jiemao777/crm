import { BadRequestException } from "@nestjs/common";
import JSZip from "jszip";
import { preserveSalesOrderDocumentColumnBreaks } from "./sales-order-document-column-breaks";
import { preserveSalesOrderDocumentDefinedNames } from "./sales-order-document-defined-names";
import { preserveSalesOrderDocumentExternalLinks } from "./sales-order-document-external-links";
import { salesOrderDocumentPrintSettings } from "./sales-order-document-print.contracts";
import { preserveSalesOrderDocumentTableMetadata } from "./sales-order-document-table-metadata";
import { readSalesOrderDocumentTemplate } from "./sales-order-document-xlsx";

export async function applySalesOrderDocumentPrintSettings(
	bytes: Buffer,
	bindings: unknown,
	raw: unknown,
) {
	const parsed = salesOrderDocumentPrintSettings.safeParse(raw);
	if (!parsed.success) throw new BadRequestException("单据打印设置无效");
	const { workbook } = await readSalesOrderDocumentTemplate(bytes, bindings);
	for (const setting of parsed.data) {
		const sheet = workbook.getWorksheet(setting.sheet);
		if (sheet?.state !== "visible")
			throw new BadRequestException("打印工作表不存在或不可见");
		if (setting.paperSize !== undefined) sheet.pageSetup.paperSize = 9;
		if (setting.rowBreaks !== undefined)
			Reflect.set(
				sheet,
				"rowBreaks",
				[...setting.rowBreaks]
					.sort((a, b) => a - b)
					.map((row) => ({ id: row, min: 0, max: 16383, man: 1 })),
			);
		for (const kind of ["header", "footer"] as const) {
			if (setting[kind] === undefined) continue;
			const literal =
				setting[kind] === null
					? ""
					: `&C${setting[kind].replaceAll("&", "&&")}`;
			sheet.headerFooter ??= {};
			if (kind === "header")
				Object.assign(sheet.headerFooter, {
					oddHeader: literal,
					evenHeader: literal,
					firstHeader: literal,
				});
			else
				Object.assign(sheet.headerFooter, {
					oddFooter: literal,
					evenFooter: literal,
					firstFooter: literal,
				});
		}
	}
	const archive = await JSZip.loadAsync(await workbook.xlsx.writeBuffer());
	await preserveSalesOrderDocumentColumnBreaks(archive, bytes);
	await preserveSalesOrderDocumentDefinedNames(archive, bytes);
	await preserveSalesOrderDocumentTableMetadata(archive, bytes);
	await preserveSalesOrderDocumentExternalLinks(archive, bytes);
	for (const entry of Object.values(archive.files))
		entry.date = new Date("2000-01-01T00:00:00Z");
	const result = await archive.generateAsync({
		type: "nodebuffer",
		compression: "DEFLATE",
		compressionOptions: { level: 6 },
		platform: "DOS",
	});
	await readSalesOrderDocumentTemplate(result, bindings);
	return result;
}
