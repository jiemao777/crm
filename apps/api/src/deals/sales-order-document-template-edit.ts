import { BadRequestException } from "@nestjs/common";
import JSZip from "jszip";
import { z } from "zod";
import { salesOrderDocumentCellEdits } from "./sales-order-document-cell-edits.contracts";
import { preserveSalesOrderDocumentColumnBreaks } from "./sales-order-document-column-breaks";
import { preserveSalesOrderDocumentDefinedNames } from "./sales-order-document-defined-names";
import { preserveSalesOrderDocumentExternalLinks } from "./sales-order-document-external-links";
import { preserveSalesOrderDocumentTableMetadata } from "./sales-order-document-table-metadata";

export { salesOrderDocumentCellEdits } from "./sales-order-document-cell-edits.contracts";

import { invalidateSalesOrderDocumentFormulas } from "./sales-order-document-formulas";
import { readSalesOrderDocumentTemplate } from "./sales-order-document-xlsx";

export const salesOrderDocumentTemplateEditInput = z
	.object({
		templateId: z.string().min(1).max(100),
		expectedVersion: z.number().int().positive(),
		requestId: z.uuidv4().toLowerCase(),
		name: z.string().trim().min(1).max(200),
		edits: salesOrderDocumentCellEdits,
	})
	.strict();

function validCellAddress(address: string) {
	const column = [...address.replace(/[0-9]+$/, "")].reduce(
		(value, letter) => value * 26 + letter.charCodeAt(0) - 64,
		0,
	);
	const row = Number(address.replace(/^[A-Z]+/, ""));
	if (column < 1 || column > 16384 || row < 1 || row > 1048576)
		throw new BadRequestException("单元格地址超过 Excel 范围");
}

export async function editSalesOrderDocumentTemplate(
	bytes: Buffer,
	bindings: unknown,
	rawEdits: unknown,
) {
	const parsed = salesOrderDocumentCellEdits.safeParse(rawEdits);
	if (!parsed.success)
		throw new BadRequestException("需要有效且不重复的单元格修改");
	const { workbook } = await readSalesOrderDocumentTemplate(bytes, bindings);
	invalidateSalesOrderDocumentFormulas(workbook);
	for (const edit of parsed.data) {
		const sheet = workbook.getWorksheet(edit.sheet);
		if (sheet?.state !== "visible")
			throw new BadRequestException("工作表不存在或不可见");
		validCellAddress(edit.address);
		const cell = sheet.getCell(edit.address);
		if (edit.freeze !== undefined) {
			const xSplit = Number(cell.col) - 1;
			const ySplit = Number(cell.row) - 1;
			if (edit.freeze && !xSplit && !ySplit)
				throw new BadRequestException("请选择冻结行列之后的第一个单元格");
			const views: typeof sheet.views = sheet.views?.length
				? sheet.views
				: [{}];
			sheet.views = views.map((view) => {
				const { style, ...preserved } = view;
				for (const key of [
					"state",
					"xSplit",
					"ySplit",
					"topLeftCell",
					"activePane",
					"style",
				])
					Reflect.deleteProperty(preserved, key);
				return edit.freeze
					? {
							...preserved,
							state: "frozen" as const,
							xSplit,
							ySplit,
							topLeftCell: edit.address,
							activeCell: edit.address,
							...(style === "pageBreakPreview" ? { style } : {}),
						}
					: {
							...preserved,
							state: "normal" as const,
							...(style ? { style } : {}),
						};
			});
		}
		if (
			Number(cell.col) > 16384 ||
			Number(cell.row) > 1048576 ||
			(cell.master.address !== cell.address &&
				(edit.value !== undefined ||
					edit.style !== undefined ||
					edit.merge !== undefined))
		)
			throw new BadRequestException("单元格地址无效，请修改合并区域的主单元格");
		if (edit.merge === null) sheet.unMergeCells(edit.address);
		else if (edit.merge) {
			validCellAddress(edit.merge.endAddress);
			const end = sheet.getCell(edit.merge.endAddress);
			const top = Number(cell.row);
			const left = Number(cell.col);
			const bottom = Number(end.row);
			const right = Number(end.col);
			if (
				bottom < top ||
				right < left ||
				bottom > 1048576 ||
				right > 16384 ||
				(bottom === top && right === left) ||
				(bottom - top + 1) * (right - left + 1) > 10000
			)
				throw new BadRequestException("合并范围无效或超过10000个单元格");
			for (let row = top; row <= bottom; row++) {
				for (let column = left; column <= right; column++) {
					if (row === top && column === left) continue;
					const target = sheet.getCell(row, column);
					if (target.value !== null && !edit.merge.discardOtherValues)
						throw new BadRequestException(
							"合并区域包含其他内容，请确认仅保留左上角内容",
						);
				}
			}
			try {
				sheet.mergeCells(`${edit.address}:${edit.merge.endAddress}`);
			} catch {
				throw new BadRequestException(
					"合并区域与已有合并区域重叠，请先取消原合并",
				);
			}
		}
		if (edit.value !== undefined) cell.value = edit.value;
		const style = edit.style;
		if (style) {
			if (style.rowHeight !== undefined)
				sheet.getRow(Number(cell.row)).height = style.rowHeight;
			if (style.columnWidth !== undefined)
				sheet.getColumn(Number(cell.col)).width = style.columnWidth;
			if (style.borders) {
				const updated = { ...cell.border };
				for (const side of ["top", "right", "bottom", "left"] as const) {
					const border = style.borders[side];
					if (border !== undefined)
						updated[side] =
							border === null
								? undefined
								: {
										style: border.style,
										color: { argb: `FF${border.color.slice(1).toUpperCase()}` },
									};
				}
				cell.border = updated;
			}
			if (style.numberFormat !== undefined) cell.numFmt = style.numberFormat;
			cell.font = {
				...cell.font,
				...(style.bold !== undefined ? { bold: style.bold } : {}),
				...(style.italic !== undefined ? { italic: style.italic } : {}),
				...(style.underline !== undefined
					? { underline: style.underline }
					: {}),
				...(style.strike !== undefined ? { strike: style.strike } : {}),
				...(style.fontSize !== undefined ? { size: style.fontSize } : {}),
				...(style.fontFamily !== undefined ? { name: style.fontFamily } : {}),
				...(style.textColor !== undefined
					? {
							color:
								style.textColor === null
									? undefined
									: { argb: `FF${style.textColor.slice(1).toUpperCase()}` },
						}
					: {}),
			};
			if (style.fillColor !== undefined)
				cell.fill =
					style.fillColor === null
						? { type: "pattern", pattern: "none" }
						: {
								type: "pattern",
								pattern: "solid",
								fgColor: {
									argb: `FF${style.fillColor.slice(1).toUpperCase()}`,
								},
							};
			cell.alignment = {
				...cell.alignment,
				...(style.horizontal !== undefined
					? { horizontal: style.horizontal }
					: {}),
				...(style.vertical !== undefined ? { vertical: style.vertical } : {}),
				...(style.wrapText !== undefined ? { wrapText: style.wrapText } : {}),
			};
		}
	}
	workbook.calcProperties.fullCalcOnLoad = true;
	const archive = await JSZip.loadAsync(await workbook.xlsx.writeBuffer());
	await preserveSalesOrderDocumentColumnBreaks(archive, bytes);
	await preserveSalesOrderDocumentDefinedNames(archive, bytes);
	await preserveSalesOrderDocumentTableMetadata(archive, bytes);
	await preserveSalesOrderDocumentExternalLinks(archive, bytes);
	for (const file of Object.values(archive.files))
		file.date = new Date("2000-01-01T00:00:00Z");
	const result = await archive.generateAsync({
		type: "nodebuffer",
		compression: "DEFLATE",
		compressionOptions: { level: 6 },
		platform: "DOS",
	});
	await readSalesOrderDocumentTemplate(result, bindings);
	return result;
}
