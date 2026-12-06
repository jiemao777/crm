import { BadRequestException } from "@nestjs/common";
import ExcelJS from "exceljs";
import { format } from "ssf";
import { z } from "zod";
import {
	salesOrderDocumentCellStyle,
	salesOrderDocumentFontStyle,
} from "./sales-order-document-cell-style";
import { salesOrderDocumentPreviewInput } from "./sales-order-document-template.contracts";
import { salesOrderDocumentTheme } from "./sales-order-document-theme";

function dimension(
	value: number | undefined,
	fallback: number,
	maximum: number,
) {
	return value !== undefined && Number.isFinite(value)
		? Math.max(0, Math.min(maximum, value))
		: fallback;
}

function gridAxis(start: number, end: number, frozen: number) {
	return Array.from(
		new Set([
			...Array.from({ length: frozen }, (_, index) => index + 1),
			...Array.from({ length: end - start + 1 }, (_, index) => start + index),
		]),
	).sort((left, right) => left - right);
}

function gridSegments(values: number[], frozen: number) {
	const segments: number[][] = [];
	for (const value of values) {
		const previous = segments.at(-1);
		const last = previous?.at(-1);
		if (
			!previous ||
			last === undefined ||
			value !== last + 1 ||
			value === frozen + 1
		)
			segments.push([value]);
		else previous.push(value);
	}
	return segments;
}

function formatCell(cell: ExcelJS.Cell, date1904: boolean) {
	const value =
		cell.type === ExcelJS.ValueType.Formula ? cell.result : cell.value;
	if (!cell.numFmt || (typeof value !== "number" && !(value instanceof Date)))
		return { formattedText: cell.text, formatError: false };
	try {
		const numericValue =
			value instanceof Date
				? 25569 + value.getTime() / 86400000 - (date1904 ? 1462 : 0)
				: value;
		if (!Number.isFinite(numericValue))
			throw new Error("Invalid numeric value");
		return {
			formattedText: format(cell.numFmt, numericValue, { date1904 }),
			formatError: false,
		};
	} catch {
		return { formattedText: cell.text, formatError: true };
	}
}

export const salesOrderDocumentGridInput = salesOrderDocumentPreviewInput
	.extend({
		sheet: z.string().min(1).max(100).optional(),
		rowStart: z.number().int().min(1).max(1048576).default(1),
		columnStart: z.number().int().min(1).max(16384).default(1),
		rowCount: z.number().int().min(1).max(50).default(50),
		columnCount: z.number().int().min(1).max(20).default(20),
	})
	.strict();

export async function salesOrderDocumentGrid(
	bytes: Buffer,
	input: Pick<
		z.infer<typeof salesOrderDocumentGridInput>,
		"sheet" | "rowStart" | "columnStart" | "rowCount" | "columnCount"
	>,
) {
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(bytes).buffer);
	const resolveColor = salesOrderDocumentTheme(workbook);
	const sheet = input.sheet
		? workbook.getWorksheet(input.sheet)
		: workbook.worksheets.find((worksheet) => worksheet.state === "visible");
	if (!sheet) throw new BadRequestException("工作表不存在");
	if (sheet.state !== "visible") throw new BadRequestException("工作表不可见");
	const totalRows = Math.max(sheet.rowCount, 1);
	const totalColumns = Math.max(sheet.columnCount, 1);
	const frozenView = sheet.views?.find((view) => view.state === "frozen");
	const freeze =
		frozenView?.state === "frozen"
			? {
					rows: Math.floor(dimension(frozenView.ySplit, 0, 1048575)),
					columns: Math.floor(dimension(frozenView.xSplit, 0, 16383)),
				}
			: null;
	if (input.rowStart > totalRows || input.columnStart > totalColumns)
		throw new BadRequestException("预览范围超出工作表");
	const rowEnd = Math.min(
		totalRows,
		input.rowStart + input.rowCount - 1,
		1048576,
	);
	const columnEnd = Math.min(
		totalColumns,
		input.columnStart + input.columnCount - 1,
		16384,
	);
	const frozenRows = Math.min(freeze?.rows ?? 0, totalRows);
	const frozenColumns = Math.min(freeze?.columns ?? 0, totalColumns);
	const rowLength =
		frozenRows +
		rowEnd -
		input.rowStart +
		1 -
		Math.max(0, Math.min(rowEnd, frozenRows) - input.rowStart + 1);
	const columnLength =
		frozenColumns +
		columnEnd -
		input.columnStart +
		1 -
		Math.max(0, Math.min(columnEnd, frozenColumns) - input.columnStart + 1);
	if (rowLength * columnLength > 10000)
		throw new BadRequestException(
			"冻结区域过大，暂无法在网页预览；请下载 Excel 查看",
		);
	const rowNumbers = gridAxis(input.rowStart, rowEnd, frozenRows);
	const columnNumbers = gridAxis(input.columnStart, columnEnd, frozenColumns);
	if (rowNumbers.length * columnNumbers.length > 10000)
		throw new BadRequestException(
			"冻结区域过大，暂无法在网页预览；请下载 Excel 查看",
		);
	const rowSegments = gridSegments(rowNumbers, frozenRows);
	const columnSegments = gridSegments(columnNumbers, frozenColumns);
	const mergedCells = new Map<
		string,
		{
			rowSpan: number;
			columnSpan: number;
			isCovered: boolean;
			master: ExcelJS.Cell;
		}
	>();
	for (const range of sheet.model.merges) {
		const [startAddress, endAddress] = range.split(":");
		if (!startAddress || !endAddress) continue;
		const master = sheet.getCell(startAddress);
		const end = sheet.getCell(endAddress);
		for (const rowSegment of rowSegments) {
			for (const columnSegment of columnSegments) {
				const visibleRows = rowSegment.filter(
					(row) =>
						row >= Number(master.row) &&
						row <= Number(end.row) &&
						!sheet.getRow(row).hidden,
				);
				const visibleColumns = columnSegment.filter(
					(column) =>
						column >= Number(master.col) &&
						column <= Number(end.col) &&
						!sheet.getColumn(column).hidden,
				);
				for (const row of visibleRows) {
					for (const column of visibleColumns) {
						const isCovered =
							row !== visibleRows[0] || column !== visibleColumns[0];
						mergedCells.set(sheet.getCell(row, column).address, {
							master,
							isCovered,
							rowSpan: isCovered ? 1 : visibleRows.length,
							columnSpan: isCovered ? 1 : visibleColumns.length,
						});
					}
				}
			}
		}
	}
	return {
		date1904: workbook.properties.date1904 === true,
		freeze,
		sheets: workbook.worksheets
			.filter((worksheet) => worksheet.state === "visible")
			.map((worksheet) => worksheet.name),
		sheet: sheet.name,
		totalRows,
		totalColumns,
		rowStart: input.rowStart,
		columnStart: input.columnStart,
		columns: columnNumbers.map((column) => {
			return {
				column,
				hidden: sheet.getColumn(column).hidden === true,
				width: dimension(
					sheet.getColumn(column).width,
					dimension(sheet.properties.defaultColWidth, 8.43, 255),
					255,
				),
			};
		}),
		rows: rowNumbers.map((row) => {
			return {
				row,
				hidden: sheet.getRow(row).hidden === true,
				height: dimension(
					sheet.getRow(row).height,
					dimension(sheet.properties.defaultRowHeight, 15, 409.5),
					409.5,
				),
				cells: columnNumbers.map((column) => {
					const cell = sheet.getCell(row, column);
					const mergedInto =
						cell.master.address === cell.address ? null : cell.master.address;
					const merge = mergedCells.get(cell.address);
					const valueCell = merge && !merge.isCovered ? merge.master : cell;
					const value = valueCell.value;
					const formatValue =
						valueCell.type === ExcelJS.ValueType.Formula
							? valueCell.result
							: value;
					const numericValue =
						formatValue instanceof Date
							? 25569 +
								formatValue.getTime() / 86400000 -
								(workbook.properties.date1904 === true ? 1462 : 0)
							: formatValue;
					return {
						formattingValue:
							typeof numericValue === "number" && Number.isFinite(numericValue)
								? numericValue
								: null,
						address: cell.address,
						rawValue:
							typeof value === "string" ||
							typeof value === "number" ||
							typeof value === "boolean"
								? value
								: null,
						text: merge?.isCovered ? "" : valueCell.text,
						appearance: salesOrderDocumentCellStyle(valueCell, resolveColor),
						richText:
							!merge?.isCovered &&
							value &&
							typeof value === "object" &&
							"richText" in value
								? value.richText.map((run) => ({
										text: run.text,
										appearance: salesOrderDocumentFontStyle(
											{ ...valueCell.font, ...run.font },
											resolveColor,
										),
									}))
								: [],
						...(merge?.isCovered
							? { formattedText: "", formatError: false }
							: formatCell(valueCell, workbook.properties.date1904 === true)),
						mergedInto,
						rowSpan: merge?.rowSpan ?? 1,
						columnSpan: merge?.columnSpan ?? 1,
						isCovered: merge?.isCovered ?? false,
						numberFormat: valueCell.numFmt ?? null,
						formula:
							!merge?.isCovered && valueCell.formula ? valueCell.formula : null,
						needsCalculation:
							!merge?.isCovered &&
							!!valueCell.formula &&
							valueCell.result === undefined,
					};
				}),
			};
		}),
	};
}
