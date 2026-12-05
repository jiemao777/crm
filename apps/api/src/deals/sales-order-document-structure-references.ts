import { BadRequestException } from "@nestjs/common";
import type ExcelJS from "exceljs";
import { invalidateSalesOrderDocumentFormulas } from "./sales-order-document-formulas";
import type { SalesOrderDocumentStructureOperation } from "./sales-order-document-structure.contracts";
import { salesOrderDocumentShiftPosition } from "./sales-order-document-structure-bindings";

const sheetName = "(?:'(?:[^']|'')+'|[\\p{L}_\\\\][\\p{L}\\p{N}_.\\\\]*)";
const qualifier = `${sheetName}(?::${sheetName})?`;
const externalName = new RegExp(
	`^(?:${sheetName})?![\\p{L}_\\\\][\\p{L}\\p{N}_.\\\\]*`,
	"u",
);
const cell = "\\$?[A-Z]{1,3}\\$?[1-9][0-9]{0,6}";
const reference = new RegExp(
	`^(?:(${qualifier})!)?(${cell}(?:\\s*:\\s*(?:(${qualifier})!)?${cell})?|\\$?[A-Z]{1,3}\\s*:\\s*\\$?[A-Z]{1,3}|\\$?[1-9][0-9]{0,6}\\s*:\\s*\\$?[1-9][0-9]{0,6})`,
	"iu",
);
const explicitEndRange = new RegExp(
	`^(${cell})\\s*:\\s*(${qualifier})!(${cell})`,
	"iu",
);

function decodeSheet(value: string) {
	return value.startsWith("'") ? value.slice(1, -1).replace(/''/g, "'") : value;
}

function coordinate(value: string) {
	const match = /^(\$?)([A-Z]*)(\$?)([0-9]*)$/i.exec(value);
	if (!match || (!match[2] && !match[4])) return null;
	const column = match[2]
		? [...match[2].toUpperCase()].reduce(
				(result, letter) => result * 26 + letter.charCodeAt(0) - 64,
				0,
			)
		: null;
	const row = match[4] ? Number(match[4]) : null;
	if (
		(column !== null && (column < 1 || column > 16384)) ||
		(row !== null && (row < 1 || row > 1048576))
	)
		return null;
	return {
		column,
		row,
		columnAbsolute: match[1] ?? "",
		rowAbsolute: match[2] ? (match[3] ?? "") : (match[1] ?? ""),
	};
}

function address(value: NonNullable<ReturnType<typeof coordinate>>) {
	let column = value.column ?? 0;
	let name = "";
	while (column) {
		column--;
		name = String.fromCharCode(65 + (column % 26)) + name;
		column = Math.floor(column / 26);
	}
	return `${name ? value.columnAbsolute + name : ""}${value.row !== null ? value.rowAbsolute + value.row : ""}`;
}

function shiftRange(
	value: string,
	operation: SalesOrderDocumentStructureOperation,
) {
	const parts = value.split(/\s*:\s*/);
	const start = coordinate(parts[0] ?? "");
	const end = parts.length === 2 ? coordinate(parts[1] ?? "") : null;
	if (!start || (parts.length === 2 && !end)) return value;
	const axis = operation.axis === "ROW" ? "row" : "column";
	const first = start[axis];
	const last = end?.[axis] ?? first;
	if (first === null || last === null) return value;
	const reversed = first > last;
	let lower = Math.min(first, last);
	let upper = Math.max(first, last);
	if (operation.action === "DELETE") {
		const deletedEnd = operation.position + operation.count - 1;
		if (lower >= operation.position && lower <= deletedEnd)
			lower = deletedEnd + 1;
		if (upper >= operation.position && upper <= deletedEnd)
			upper = operation.position - 1;
		if (lower > upper) return "#REF!";
	}
	const shiftedStart = salesOrderDocumentShiftPosition(lower, operation);
	const shiftedEnd = salesOrderDocumentShiftPosition(upper, operation);
	if (shiftedStart === null || shiftedEnd === null) return "#REF!";
	start[axis] = reversed ? shiftedEnd : shiftedStart;
	if (end) end[axis] = reversed ? shiftedStart : shiftedEnd;
	return end ? `${address(start)}:${address(end)}` : address(start);
}

function shiftQualifiedRange(
	qualifier: string | undefined,
	range: string,
	sheet: string,
	operation: SalesOrderDocumentStructureOperation,
	sheets: string[],
) {
	if (!qualifier)
		return sheet.toUpperCase() === operation.sheet.toUpperCase()
			? shiftRange(range, operation)
			: range;
	const decoded = decodeSheet(qualifier);
	if (decoded.includes("[") && decoded.includes("]"))
		return `${qualifier}!${range}`;
	if (!decoded.includes(":"))
		return decoded.toUpperCase() === operation.sheet.toUpperCase()
			? `${qualifier}!${shiftRange(range, operation)}`
			: `${qualifier}!${range}`;
	const [first, last] =
		qualifier.startsWith("'") &&
		qualifier.endsWith("'") &&
		!qualifier.includes("':'")
			? decoded.split(":")
			: qualifier.split(":").map(decodeSheet);
	const from = sheets.findIndex(
		(name) => name.toUpperCase() === first?.toUpperCase(),
	);
	const to = sheets.findIndex(
		(name) => name.toUpperCase() === last?.toUpperCase(),
	);
	if (from < 0 || to < 0)
		throw new BadRequestException("三维公式引用的工作表不存在");
	const names = sheets.slice(Math.min(from, to), Math.max(from, to) + 1);
	if (
		!names.some((name) => name.toUpperCase() === operation.sheet.toUpperCase())
	)
		return `${qualifier}!${range}`;
	if (shiftRange(range, operation) === range) return `${qualifier}!${range}`;
	throw new BadRequestException("受影响的三维公式引用尚不支持行列结构修改");
}

export function shiftSalesOrderDocumentReferences(
	formula: string,
	sheet: string,
	operation: SalesOrderDocumentStructureOperation,
	sheets: string[],
) {
	if (formula.length > 8192)
		throw new BadRequestException("公式超过 Excel 支持长度");
	let result = "";
	for (let index = 0; index < formula.length; ) {
		const character = formula[index];
		if (character === '"') {
			const start = index++;
			while (index < formula.length) {
				if (formula[index++] !== '"') continue;
				if (formula[index] === '"') index++;
				else break;
			}
			result += formula.slice(start, index);
			continue;
		}
		if (character === "[") {
			const start = index;
			let depth = 0;
			do {
				if (formula[index] === "[") depth++;
				if (formula[index] === "]") depth--;
				index++;
			} while (index < formula.length && depth);
			if (/^[^+*/(),;\s]*!/.test(formula.slice(index))) {
				const named = externalName.exec(formula.slice(index));
				if (
					named &&
					!/[\p{L}\p{N}_.\\[(]/u.test(formula[index + named[0].length] ?? "") &&
					reference.exec(named[0])?.[0] !== named[0]
				) {
					result += formula.slice(start, index) + named[0];
					index += named[0].length;
					continue;
				}
				const external = reference.exec(formula.slice(index));
				if (!external?.[1] || external[3])
					throw new BadRequestException("结构修改不支持该外部工作簿公式引用");
				const following = formula[index + external[0].length] ?? "";
				if (/[\p{L}\p{N}_.\\[(]/u.test(following))
					throw new BadRequestException("外部工作簿公式引用无效");
				result += formula.slice(start, index) + external[0];
				index += external[0].length;
				continue;
			}
			result += formula.slice(start, index);
			continue;
		}
		const match = reference.exec(formula.slice(index));
		const previous = formula[index - 1] ?? "";
		const following = match ? (formula[index + match[0].length] ?? "") : "";
		if (
			match &&
			!/[\p{L}\p{N}_.\\!]/u.test(previous) &&
			!/[\p{L}\p{N}_.\\[(]/u.test(following)
		) {
			const explicit = explicitEndRange.exec(match[0]);
			if (
				explicit &&
				!sheets.some(
					(name) => name.toUpperCase() === explicit[1]?.toUpperCase(),
				)
			) {
				if (
					decodeSheet(explicit[2] ?? "").toUpperCase() !== sheet.toUpperCase()
				)
					throw new BadRequestException("跨工作表范围公式尚不支持行列结构修改");
				result += shiftQualifiedRange(
					explicit[2],
					`${explicit[1]}:${explicit[3]}`,
					sheet,
					operation,
					sheets,
				);
				index += match[0].length;
				continue;
			}
			let range = match[2] ?? "";
			let rangeSheet = match[1];
			if (match[3]) {
				if (
					decodeSheet(match[3]).toUpperCase() !==
					(rangeSheet ? decodeSheet(rangeSheet) : sheet).toUpperCase()
				)
					throw new BadRequestException("跨工作表范围公式尚不支持行列结构修改");
				range = range.replace(`${match[3]}!`, "");
				rangeSheet ??= match[3];
			}
			result += shiftQualifiedRange(
				rangeSheet,
				range,
				sheet,
				operation,
				sheets,
			);
			index += match[0].length;
		} else {
			result += character;
			index++;
		}
	}
	if (result.length > 8192)
		throw new BadRequestException("结构修改后的公式超过 Excel 支持长度");
	return result;
}

export function shiftSalesOrderDocumentWorkbookReferences(
	workbook: ExcelJS.Workbook,
	operation: SalesOrderDocumentStructureOperation,
) {
	invalidateSalesOrderDocumentFormulas(workbook);
	const sheets = workbook.worksheets.map((sheet) => sheet.name);
	for (const sheet of workbook.worksheets) {
		sheet.eachRow((row) =>
			row.eachCell((cell) => {
				const value = cell.value;
				if (
					cell.master.address !== cell.address ||
					!value ||
					typeof value !== "object" ||
					!("formula" in value)
				)
					return;
				if (typeof value.formula !== "string") return;
				const updated = {
					...value,
					formula: shiftSalesOrderDocumentReferences(
						value.formula,
						sheet.name,
						operation,
						sheets,
					),
				};
				const range = Reflect.get(value, "ref");
				if (typeof range === "string")
					Reflect.set(
						updated,
						"ref",
						shiftSalesOrderDocumentReferences(
							range,
							sheet.name,
							operation,
							sheets,
						),
					);
				delete updated.result;
				cell.value = updated;
			}),
		);
	}
}
