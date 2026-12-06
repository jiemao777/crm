import { BadRequestException } from "@nestjs/common";
import type { z } from "zod";
import {
	type SalesOrderDocumentStructureOperation,
	salesOrderDocumentStructureOperations,
} from "./sales-order-document-structure.contracts";
import { salesOrderDocumentBindings } from "./sales-order-document-template.contracts";

type Bindings = z.infer<typeof salesOrderDocumentBindings>;

export function salesOrderDocumentShiftBoundary(
	value: number,
	operation: SalesOrderDocumentStructureOperation,
) {
	return operation.action === "INSERT"
		? value + (operation.position <= value ? operation.count : 0)
		: value -
				Math.max(0, Math.min(operation.count, value - operation.position + 1));
}

function columnNumber(column: string) {
	return [...column].reduce(
		(number, letter) => number * 26 + letter.charCodeAt(0) - 64,
		0,
	);
}

function columnName(column: number) {
	let result = "";
	while (column) {
		column--;
		result = String.fromCharCode(65 + (column % 26)) + result;
		column = Math.floor(column / 26);
	}
	return result;
}

export function salesOrderDocumentShiftPosition(
	position: number,
	operation: SalesOrderDocumentStructureOperation,
) {
	const maximum = operation.axis === "ROW" ? 1048576 : 16384;
	if (!Number.isInteger(position) || position < 1 || position > maximum)
		throw new BadRequestException("字段映射坐标超过 Excel 范围");
	if (position < operation.position) return position;
	if (
		operation.action === "DELETE" &&
		position < operation.position + operation.count
	)
		return null;
	const result =
		position +
		(operation.action === "INSERT" ? operation.count : -operation.count);
	if (result > maximum)
		throw new BadRequestException("结构修改将字段映射移出 Excel 范围");
	return result;
}

export function shiftSalesOrderDocumentBindings(
	rawBindings: unknown,
	rawOperations: unknown,
) {
	const parsedBindings = salesOrderDocumentBindings.safeParse(rawBindings);
	const parsedOperations =
		salesOrderDocumentStructureOperations.safeParse(rawOperations);
	if (!parsedBindings.success || !parsedOperations.success)
		throw new BadRequestException("模板字段映射或行列修改无效");
	let bindings: Bindings = structuredClone(parsedBindings.data);
	const removed: { operation: number; address: string; field: string }[] = [];
	for (const [index, operation] of parsedOperations.data.entries()) {
		if (operation.sheet !== bindings.sheet) continue;
		const cells: Bindings["cells"] = {};
		for (const [address, field] of Object.entries(bindings.cells)) {
			const letters = address.replace(/[0-9]+$/, "");
			const row = Number(address.replace(/^[A-Z]+/, ""));
			const column = columnNumber(letters);
			if (column > 16384 || row > 1048576)
				throw new BadRequestException("字段映射坐标超过 Excel 范围");
			const shifted = salesOrderDocumentShiftPosition(
				operation.axis === "ROW" ? row : column,
				operation,
			);
			if (shifted === null) removed.push({ operation: index, address, field });
			else
				cells[
					operation.axis === "ROW"
						? `${letters}${shifted}`
						: `${columnName(shifted)}${row}`
				] = field;
		}
		let items = bindings.items ? structuredClone(bindings.items) : undefined;
		if (items && operation.axis === "COLUMN") {
			const columns: typeof items.columns = {};
			for (const [column, field] of Object.entries(items.columns)) {
				const shifted = salesOrderDocumentShiftPosition(
					columnNumber(column),
					operation,
				);
				if (shifted === null)
					removed.push({
						operation: index,
						address: `${column}${items.startRow}:${column}${items.startRow + items.capacity - 1}`,
						field,
					});
				else columns[columnName(shifted)] = field;
			}
			items = Object.keys(columns).length ? { ...items, columns } : undefined;
		} else if (items) {
			const start = items.startRow;
			const end = start + items.capacity - 1;
			if (operation.action === "INSERT") {
				if (operation.position <= start) {
					const shifted = salesOrderDocumentShiftPosition(start, operation);
					if (shifted === null)
						throw new BadRequestException("插入行时无法定位明细起始行");
					items.startRow = shifted;
				} else if (operation.position <= end) items.capacity += operation.count;
			} else {
				const deletedEnd = operation.position + operation.count - 1;
				const overlap = Math.max(
					0,
					Math.min(end, deletedEnd) - Math.max(start, operation.position) + 1,
				);
				if (overlap)
					for (const [column, field] of Object.entries(items.columns))
						removed.push({
							operation: index,
							address: `${column}${Math.max(start, operation.position)}:${column}${Math.min(end, deletedEnd)}`,
							field,
						});
				items.capacity -= overlap;
				items.startRow =
					start -
					Math.max(0, Math.min(start - 1, deletedEnd) - operation.position + 1);
				if (!items.capacity) items = undefined;
			}
			if (
				items &&
				(items.capacity > 1000 || items.startRow + items.capacity - 1 > 1048576)
			)
				throw new BadRequestException("结构修改后的订单明细区域超过支持范围");
		}
		bindings = { sheet: bindings.sheet, cells, ...(items ? { items } : {}) };
	}
	const validated = salesOrderDocumentBindings.safeParse(bindings);
	if (!validated.success)
		throw new BadRequestException("结构修改后的字段映射无效");
	return { bindings: validated.data, removed };
}
