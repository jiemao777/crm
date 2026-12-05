import { BadRequestException } from "@nestjs/common";
import type ExcelJS from "exceljs";
import JSZip from "jszip";
import { SaxesParser } from "saxes";
import { z } from "zod";
import { salesOrderDocumentSheetPaths } from "./sales-order-document-column-breaks";

export async function restoreSalesOrderDocumentConditionalFormulas(
	workbook: ExcelJS.Workbook,
	bytes: Buffer,
) {
	const zip = await JSZip.loadAsync(bytes);
	for (const [name, path] of await salesOrderDocumentSheetPaths(zip)) {
		const sheet = workbook.getWorksheet(name);
		const xml = await zip.file(path)?.async("string");
		if (!sheet || !xml) throw new BadRequestException("条件格式工作表不存在");
		const formats = z
			.array(
				z.looseObject({
					ref: z.string(),
					rules: z.array(
						z.looseObject({
							priority: z.number(),
							cfvo: z
								.array(z.looseObject({ value: z.unknown().optional() }))
								.optional(),
						}),
					),
				}),
			)
			.parse(Reflect.get(sheet.model, "conditionalFormattings") ?? []);
		let ref = "";
		let priority = 0;
		let index = 0;
		const parser = new SaxesParser({ xmlns: false });
		parser.on("doctype", () => {
			throw new BadRequestException("不支持工作表声明");
		});
		parser.on("opentag", (tag) => {
			const local = tag.name.split(":").at(-1);
			if (local === "conditionalFormatting") ref = tag.attributes.sqref ?? "";
			if (local === "cfRule") {
				priority = Number(tag.attributes.priority);
				index = 0;
			}
			if (local !== "cfvo" || !ref) return;
			const position = index++;
			if (tag.attributes.type !== "formula") return;
			const value = tag.attributes.val;
			if (!value || value.length > 8192)
				throw new BadRequestException("条件格式阈值公式无效");
			const rule = formats
				.find((entry) => entry.ref === ref)
				?.rules.find((entry) => entry.priority === priority);
			if (!rule || !("cfvo" in rule) || !rule.cfvo?.[position])
				throw new BadRequestException("条件格式阈值无法恢复");
			rule.cfvo[position].value = value;
		});
		parser.on("closetag", (tag) => {
			if (tag.name.split(":").at(-1) === "conditionalFormatting") ref = "";
		});
		parser.write(xml).close();
		Reflect.set(sheet, "conditionalFormattings", formats);
	}
}
