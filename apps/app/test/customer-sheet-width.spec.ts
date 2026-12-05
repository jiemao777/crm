import { expect, test } from "bun:test";
import {
	clampCustomerSheetWidth,
	customerSheetWidthFromPointer,
	customerSheetWidthLimits,
	parseStoredCustomerSheetWidth,
} from "../../../packages/ui/src/lib/customer-sheet-width";

test("width stays inside the shared limits on a wide screen", () => {
	expect(clampCustomerSheetWidth(720, 1536)).toBe(720);
	expect(clampCustomerSheetWidth(2000, 1536)).toBe(
		customerSheetWidthLimits.max,
	);
	expect(clampCustomerSheetWidth(120, 1536)).toBe(customerSheetWidthLimits.min);
});

test("narrow screens keep a usable workspace beside the drawer", () => {
	expect(clampCustomerSheetWidth(900, 900)).toBe(580);
	expect(clampCustomerSheetWidth(900, 700)).toBe(480);
	expect(clampCustomerSheetWidth(Number.NaN, 1536)).toBe(
		customerSheetWidthLimits.defaultWidth,
	);
});

test("dragging left widens and dragging right narrows", () => {
	expect(customerSheetWidthFromPointer(600, 900, 800, 1536)).toBe(700);
	expect(customerSheetWidthFromPointer(600, 900, 1000, 1536)).toBe(500);
	expect(customerSheetWidthFromPointer(600, 900, 200, 1536)).toBe(
		customerSheetWidthLimits.max,
	);
});

test("stored widths are parsed defensively", () => {
	expect(parseStoredCustomerSheetWidth("640")).toBe(640);
	expect(parseStoredCustomerSheetWidth("640.6")).toBe(641);
	expect(parseStoredCustomerSheetWidth("")).toBeNull();
	expect(parseStoredCustomerSheetWidth(null)).toBeNull();
	expect(parseStoredCustomerSheetWidth("not-a-number")).toBeNull();
});
