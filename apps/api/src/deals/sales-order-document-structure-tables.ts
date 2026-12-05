import { BadRequestException } from "@nestjs/common";
import type ExcelJS from "exceljs";
import { z } from "zod";
import type { SalesOrderDocumentStructureOperation } from "./sales-order-document-structure.contracts";
import { salesOrderDocumentShiftPosition } from "./sales-order-document-structure-bindings";
import { shiftSalesOrderDocumentReferences } from "./sales-order-document-structure-references";
import type { SalesOrderDocumentTableReferenceChange } from "./sales-order-document-table-references";

const tablesSchema = z.array(
	z.looseObject({
		name: z.string(),
		tableRef: z.string(),
		autoFilterRef: z.string().optional(),
		headerRow: z.boolean(),
		totalsRow: z.boolean(),
		columns: z.array(z.looseObject({ name: z.string() })),
	}),
);

function coordinate(address: string) {
	const letters = address.replace(/[0-9]+$/, "");
	return {
		row: Number(address.replace(/^[A-Z]+/, "")),
		column: [...letters].reduce(
			(value, letter) => value * 26 + letter.charCodeAt(0) - 64,
			0,
		),
	};
}

function columnName(position: number) {
	let name = "";
	while (position) {
		position--;
		name = String.fromCharCode(65 + (position % 26)) + name;
		position = Math.floor(position / 26);
	}
	return name;
}

export function shiftSalesOrderDocumentTables(
	sheet: ExcelJS.Worksheet,
	operation: SalesOrderDocumentStructureOperation,
	sheets: string[],
) {
	const tables = tablesSchema.parse(Reflect.get(sheet.model, "tables") ?? []);
	const headers: { address: string; value: string }[] = [];
	const removed: SalesOrderDocumentTableReferenceChange[] = [];
	const contexts = tables.map((table) => {
		const [first, last] = table.tableRef.split(":");
		if (!first || !last) throw new BadRequestException("Excel 表格范围无效");
		const start = coordinate(first);
		const end = coordinate(last);
		return {
			sheet: sheet.name,
			table: table.name,
			firstRow: start.row,
			lastRow: end.row,
			firstColumn: start.column,
			lastColumn: end.column,
		};
	});
	const moved = tables.flatMap((table) => {
		const [startAddress, endAddress] = table.tableRef.split(":");
		if (!startAddress || !endAddress)
			throw new BadRequestException("Excel 表格范围无效");
		const start = coordinate(startAddress);
		const end = coordinate(endAddress);
		if (table.columns.length !== end.column - start.column + 1)
			throw new BadRequestException("Excel 表格列定义与范围不一致");
		const range = shiftSalesOrderDocumentReferences(
			table.tableRef,
			sheet.name,
			operation,
			sheets,
		);
		if (range === "#REF!") {
			removed.push({
				table: table.name,
				columns: table.columns.map((column) => column.name),
				deleted: true,
				orderedColumns: table.columns.map((column) => column.name),
			});
			return [];
		}
		if (
			operation.axis === "ROW" &&
			operation.action === "DELETE" &&
			table.headerRow &&
			operation.position <= start.row &&
			operation.position + operation.count > start.row
		)
			throw new BadRequestException("删除 Excel 表格标题行尚需进一步验证");
		const newStart = coordinate(range.split(":")[0] ?? "");
		const newEnd = coordinate(range.split(":")[1] ?? "");
		const removedColumns: string[] = [];
		let columns = table.columns;
		if (operation.axis === "COLUMN") {
			columns = table.columns.filter((column, index) => {
				const survives =
					salesOrderDocumentShiftPosition(start.column + index, operation) !==
					null;
				if (!survives) removedColumns.push(column.name);
				return survives;
			});
			if (
				operation.action === "INSERT" &&
				operation.position > start.column &&
				operation.position <= end.column
			) {
				const names = new Set(
					columns.map((column) => column.name.toUpperCase()),
				);
				const inserted = Array.from({ length: operation.count }, () => {
					let suffix = 1;
					while (names.has(`COLUMN${suffix}`)) suffix++;
					const name = `Column${suffix}`;
					names.add(name.toUpperCase());
					return { name, filterButton: true };
				});
				columns = [
					...columns.slice(0, operation.position - start.column),
					...inserted,
					...columns.slice(operation.position - start.column),
				];
				if (table.headerRow)
					inserted.forEach((column, index) => {
						headers.push({
							address: `${columnName(operation.position + index)}${newStart.row}`,
							value: column.name,
						});
					});
			}
		}
		if (removedColumns.length)
			removed.push({
				table: table.name,
				columns: removedColumns,
				deleted: false,
				orderedColumns: table.columns.map((column) => column.name),
			});
		const totalsRow =
			table.totalsRow &&
			!(
				operation.axis === "ROW" &&
				operation.action === "DELETE" &&
				operation.position <= end.row &&
				operation.position + operation.count > end.row
			);
		if (columns.length !== newEnd.column - newStart.column + 1)
			throw new BadRequestException("结构修改后的 Excel 表格列数不一致");
		const autoFilterRef = `${columnName(newStart.column)}${newStart.row}:${columnName(newEnd.column)}${Math.max(newStart.row, newEnd.row - (totalsRow ? 1 : 0))}`;
		return [{ ...table, columns, tableRef: range, autoFilterRef, totalsRow }];
	});
	return { tables: moved, headers, removed, contexts };
}
