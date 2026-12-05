import { BadRequestException } from "@nestjs/common";
import type ExcelJS from "exceljs";
import { z } from "zod";
import type { SalesOrderDocumentStructureOperation } from "./sales-order-document-structure.contracts";
import { shiftSalesOrderDocumentReferences } from "./sales-order-document-structure-references";

const endpoint = z.union([
	z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}$/),
	z
		.object({
			row: z.number().int().min(1).max(1048576),
			column: z.number().int().min(1).max(16384),
		})
		.strict(),
]);

function address(raw: z.infer<typeof endpoint>) {
	if (typeof raw === "string") return raw;
	let column = raw.column;
	let letters = "";
	while (column) {
		column--;
		letters = String.fromCharCode(65 + (column % 26)) + letters;
		column = Math.floor(column / 26);
	}
	return `${letters}${raw.row}`;
}

export function shiftSalesOrderDocumentAutoFilter(
	value: ExcelJS.AutoFilter | undefined,
	sheet: string,
	operation: SalesOrderDocumentStructureOperation,
	sheets: string[],
) {
	if (value === undefined) return undefined;
	let range: string;
	if (typeof value === "string") range = value;
	else {
		const parsed = z
			.object({ from: endpoint, to: endpoint })
			.strict()
			.safeParse(value);
		if (!parsed.success) throw new BadRequestException("自动筛选区域无效");
		range = `${address(parsed.data.from)}:${address(parsed.data.to)}`;
	}
	const updated = shiftSalesOrderDocumentReferences(
		range,
		sheet,
		operation,
		sheets,
	);
	return updated === "#REF!" ? undefined : updated;
}
