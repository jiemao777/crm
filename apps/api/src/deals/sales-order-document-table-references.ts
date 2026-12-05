import { BadRequestException } from "@nestjs/common";
import type ExcelJS from "exceljs";
import { invalidateSalesOrderDocumentFormulas } from "./sales-order-document-formulas";

export type SalesOrderDocumentTableReferenceChange = {
	table: string;
	columns: string[];
	deleted: boolean;
	orderedColumns?: string[];
};

export function shiftSalesOrderDocumentTableReferences(
	formula: string,
	changes: SalesOrderDocumentTableReferenceChange[],
	localTable?: string,
) {
	let result = "";
	let index = 0;
	while (index < formula.length) {
		if (formula[index] === '"') {
			const start = index++;
			while (index < formula.length) {
				if (formula[index++] !== '"') continue;
				if (formula[index] === '"') index++;
				else break;
			}
			result += formula.slice(start, index);
			continue;
		}
		const prefix = /^[\p{L}_\\][\p{L}\p{N}_.\\]*/u.exec(formula.slice(index));
		const bracket = prefix ? index + prefix[0].length : index;
		if (formula[bracket] !== "[") {
			if (prefix) {
				result += prefix[0];
				index += prefix[0].length;
			} else result += formula[index++];
			continue;
		}
		let depth = 0;
		let end = bracket;
		const fields: { name: string; start: number; end: number }[] = [];
		let leaf = "";
		let leafStart = bracket + 1;
		let escaped = false;
		for (; end < formula.length; end++) {
			const character = formula[end] ?? "";
			if (escaped) {
				leaf += character;
				escaped = false;
				continue;
			}
			if (character === "'") {
				escaped = true;
				continue;
			}
			if (character === "[") {
				depth++;
				leaf = "";
				leafStart = end + 1;
			} else if (character === "]") {
				if (leaf && formula[leafStart] !== "#")
					fields.push({
						name: formula[leafStart] === "@" ? leaf.slice(1) : leaf,
						start: leafStart,
						end,
					});
				leaf = "";
				if (--depth === 0) {
					end++;
					break;
				}
			} else leaf += character;
		}
		if (depth !== 0) throw new BadRequestException("Excel 表格公式括号不完整");
		const table = prefix?.[0] ?? localTable;
		const change = changes.find(
			(value) => value.table.toUpperCase() === table?.toUpperCase(),
		);
		const deletedField = fields.some((field) =>
			change?.columns.some(
				(column) => column.toUpperCase() === field.name.toUpperCase(),
			),
		);
		let replacement = formula.slice(index, end);
		if (change?.deleted) replacement = "#REF!";
		else if (change) {
			const pair = fields.findIndex((field, position) => {
				const next = fields[position + 1];
				return next && formula.slice(field.end, next.start) === "]:[";
			});
			if (pair >= 0) {
				const first = fields[pair];
				const last = fields[pair + 1];
				const ordered = change.orderedColumns;
				if (!first || !last || !ordered)
					throw new BadRequestException("结构化范围引用缺少原始列顺序");
				const begin = ordered.findIndex(
					(name) => name.toUpperCase() === first.name.toUpperCase(),
				);
				const finish = ordered.findIndex(
					(name) => name.toUpperCase() === last.name.toUpperCase(),
				);
				if (begin < 0 || finish < 0)
					throw new BadRequestException("结构化范围引用包含未知表格列");
				const survivors = ordered
					.slice(Math.min(begin, finish), Math.max(begin, finish) + 1)
					.filter(
						(name) =>
							!change.columns.some(
								(removed) => removed.toUpperCase() === name.toUpperCase(),
							),
					);
				if (begin > finish) survivors.reverse();
				if (!survivors.length) replacement = "#REF!";
				else {
					const encode = (name: string) => name.replace(/[\[\]#@']/g, "'$&");
					const newFirst = survivors[0] ?? "";
					const newLast = survivors[survivors.length - 1] ?? "";
					replacement =
						formula.slice(index, first.start) +
						(formula[first.start] === "@" ? "@" : "") +
						encode(newFirst) +
						formula.slice(first.end, last.start) +
						encode(newLast) +
						formula.slice(last.end, end);
				}
			} else if (deletedField) replacement = "#REF!";
		}
		result += replacement;
		index = end;
	}
	return result;
}

export function shiftSalesOrderDocumentWorkbookTableReferences(
	workbook: ExcelJS.Workbook,
	changes: SalesOrderDocumentTableReferenceChange[],
	contexts: {
		sheet: string;
		table: string;
		firstRow: number;
		lastRow: number;
		firstColumn: number;
		lastColumn: number;
	}[],
) {
	invalidateSalesOrderDocumentFormulas(workbook);
	for (const sheet of workbook.worksheets)
		sheet.eachRow((row) =>
			row.eachCell((cell) => {
				const value = cell.value;
				if (
					cell.master.address !== cell.address ||
					!value ||
					typeof value !== "object" ||
					!("formula" in value) ||
					typeof value.formula !== "string"
				)
					return;
				const context = contexts.find(
					(entry) =>
						entry.sheet === sheet.name &&
						row.number >= entry.firstRow &&
						row.number <= entry.lastRow &&
						Number(cell.col) >= entry.firstColumn &&
						Number(cell.col) <= entry.lastColumn,
				);
				const updated = {
					...value,
					formula: shiftSalesOrderDocumentTableReferences(
						value.formula,
						changes,
						context?.table,
					),
				};
				delete updated.result;
				cell.value = updated;
			}),
		);
}
