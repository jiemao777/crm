import { expect, test } from "bun:test";
import { shiftSalesOrderDocumentBindings } from "../src/deals/sales-order-document-structure-bindings";

const bindings = {
	sheet: "PI",
	cells: { A1: "order.number" as const, D15: "order.totalAmount" as const },
	items: {
		startRow: 5,
		capacity: 5,
		columns: { A: "description" as const, C: "quantity" as const },
	},
};

test("inserting above or within items moves fields and grows only the affected item region", () => {
	const original = structuredClone(bindings);
	const before = shiftSalesOrderDocumentBindings(bindings, [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 5, count: 2 },
	]);
	expect(before.bindings).toEqual({
		...bindings,
		cells: { A1: "order.number", D17: "order.totalAmount" },
		items: { ...bindings.items, startRow: 7 },
	});
	const within = shiftSalesOrderDocumentBindings(bindings, [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 7, count: 2 },
	]);
	expect(within.bindings.items).toEqual({ ...bindings.items, capacity: 7 });
	expect(within.bindings.cells).toEqual({
		A1: "order.number",
		D17: "order.totalAmount",
	});
	expect(within.removed).toEqual([]);
	expect(bindings).toEqual(original);
});

test("deleting across the item start preserves the surviving contiguous region and reports removed fields", () => {
	const result = shiftSalesOrderDocumentBindings(bindings, [
		{ sheet: "PI", axis: "ROW", action: "DELETE", position: 3, count: 4 },
	]);
	expect(result.bindings.items).toEqual({
		...bindings.items,
		startRow: 3,
		capacity: 3,
	});
	expect(result.bindings.cells).toEqual({
		A1: "order.number",
		D11: "order.totalAmount",
	});
	expect(result.removed).toEqual([
		{ operation: 0, address: "A5:A6", field: "description" },
		{ operation: 0, address: "C5:C6", field: "quantity" },
	]);
});

test("deleting a whole item region removes its mapping and deleting a bound cell reports it", () => {
	const result = shiftSalesOrderDocumentBindings(bindings, [
		{ sheet: "PI", axis: "ROW", action: "DELETE", position: 5, count: 5 },
		{ sheet: "PI", axis: "ROW", action: "DELETE", position: 1, count: 1 },
	]);
	expect(result.bindings).toEqual({
		sheet: "PI",
		cells: { D9: "order.totalAmount" },
	});
	expect(result.removed.at(-1)).toEqual({
		operation: 1,
		address: "A1",
		field: "order.number",
	});
});

test("column edits shift cells and item columns in sequential current coordinates", () => {
	const result = shiftSalesOrderDocumentBindings(bindings, [
		{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 2, count: 25 },
		{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 28, count: 1 },
	]);
	expect(result.bindings.cells).toEqual({
		A1: "order.number",
		AB15: "order.totalAmount",
	});
	expect(result.bindings.items?.columns).toEqual({ A: "description" });
	expect(result.removed).toEqual([
		{ operation: 1, address: "AB5:AB9", field: "quantity" },
	]);
});

test("deleting the last item column removes items and edits on another sheet preserve bindings", () => {
	const other = shiftSalesOrderDocumentBindings(bindings, [
		{ sheet: "Other", axis: "COLUMN", action: "DELETE", position: 1, count: 4 },
	]);
	expect(other.bindings).toEqual(bindings);
	expect(other.removed).toEqual([]);
	const deleted = shiftSalesOrderDocumentBindings(bindings, [
		{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 1, count: 4 },
	]);
	expect(deleted.bindings).toEqual({ sheet: "PI", cells: {} });
	expect(deleted.removed).toHaveLength(4);
});

test("structural edits reject invalid positions and mapping or item overflow", () => {
	for (const operation of [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 0, count: 1 },
		{
			sheet: "PI",
			axis: "COLUMN",
			action: "DELETE",
			position: 16384,
			count: 2,
		},
		{ sheet: "PI", axis: "ROW", action: "DELETE", position: 1048576, count: 2 },
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 1001 },
	])
		expect(() =>
			shiftSalesOrderDocumentBindings(bindings, [operation]),
		).toThrow();
	expect(() =>
		shiftSalesOrderDocumentBindings(
			{ sheet: "PI", cells: { XFD1: "order.number" } },
			[
				{
					sheet: "PI",
					axis: "COLUMN",
					action: "INSERT",
					position: 1,
					count: 1,
				},
			],
		),
	).toThrow("移出 Excel 范围");
	expect(() =>
		shiftSalesOrderDocumentBindings(
			{ ...bindings, items: { ...bindings.items, capacity: 1000 } },
			[{ sheet: "PI", axis: "ROW", action: "INSERT", position: 6, count: 1 }],
		),
	).toThrow("订单明细区域超过");
	expect(() =>
		shiftSalesOrderDocumentBindings(
			{
				sheet: "PI",
				cells: {},
				items: {
					startRow: 1048576,
					capacity: 1,
					columns: { A: "description" },
				},
			},
			[{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 1 }],
		),
	).toThrow();
});

test("insert then delete the inserted coordinates restores the original mapping", () => {
	const result = shiftSalesOrderDocumentBindings(bindings, [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 6, count: 3 },
		{ sheet: "PI", axis: "ROW", action: "DELETE", position: 6, count: 3 },
		{ sheet: "PI", axis: "COLUMN", action: "INSERT", position: 1, count: 2 },
		{ sheet: "PI", axis: "COLUMN", action: "DELETE", position: 1, count: 2 },
	]);
	expect(result.bindings).toEqual(bindings);
});

test("edits at item boundaries preserve only the actual surviving rows", () => {
	for (const [position, count, startRow, capacity] of [
		[1, 2, 3, 5],
		[7, 5, 5, 2],
		[10, 2, 5, 5],
	] as const) {
		const result = shiftSalesOrderDocumentBindings(bindings, [
			{ sheet: "PI", axis: "ROW", action: "DELETE", position, count },
		]);
		expect(result.bindings.items).toEqual({
			...bindings.items,
			startRow,
			capacity,
		});
	}
	const after = shiftSalesOrderDocumentBindings(bindings, [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 10, count: 2 },
	]);
	expect(after.bindings.items).toEqual(bindings.items);
	expect(after.bindings.cells.D17).toBe("order.totalAmount");
});
