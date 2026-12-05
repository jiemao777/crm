import { expect, test } from "bun:test";
import {
	formatLogisticsMeasurement,
	logisticsDraft,
	parseLogisticsDraft,
	productVolume,
} from "../app/(app)/[slug]/products/product-logistics-editor";

test("product inputs truncate observed precision and preserve partial or invalid drafts", () => {
	expect(formatLogisticsMeasurement("length", "1.239")).toBe("1.23");
	expect(formatLogisticsMeasurement("width", "1.234567")).toBe("1.23");
	expect(formatLogisticsMeasurement("height", "1.2")).toBe("1.2");
	expect(formatLogisticsMeasurement("netWeight", "1.234567")).toBe("1.2345");
	expect(formatLogisticsMeasurement("volume", "0.123456")).toBe("0.123456");
	expect(formatLogisticsMeasurement("length", "")).toBe("");
	expect(formatLogisticsMeasurement("length", "1.")).toBe("1.");
	expect(formatLogisticsMeasurement("length", "-1")).toBe("-1");
	expect(formatLogisticsMeasurement("length", "NaN")).toBe("NaN");
});

test("packaging and carton inputs retain their separately observed precision", () => {
	expect(formatLogisticsMeasurement("length", "1.239", "packaging")).toBe(
		"1.23",
	);
	expect(
		formatLogisticsMeasurement("grossWeight", "1.234567", "packaging"),
	).toBe("1.2345");
	expect(formatLogisticsMeasurement("length", "1.239", "carton")).toBe("1.23");
	expect(formatLogisticsMeasurement("netWeight", "1.234567", "carton")).toBe(
		"1.23",
	);
	expect(formatLogisticsMeasurement("grossWeight", "1.234567", "carton")).toBe(
		"1.23",
	);
	expect(
		formatLogisticsMeasurement("productCount", "1.23456789", "carton"),
	).toBe("1.23");
	expect(
		formatLogisticsMeasurement("productCount", "1.23456789", "packaging"),
	).toBe("1.23456789");
});

test("volume matches observed centimeter-to-meter rounding and reports incomplete dimensions", () => {
	expect(productVolume("10", "20", "30")).toBe("0.006");
	expect(productVolume("11", "20", "30")).toBe("0.0066");
	expect(productVolume("0", "20", "30")).toBe("0");
	expect(productVolume("0.000001", "0.000001", "0.000001")).toBe("0");
	expect(productVolume("1.23", "1", "1")).toBe("0.000001");
	expect(productVolume("1.5", "1", "1")).toBe("0.000001");
	expect(productVolume("1.56", "1", "1")).toBe("0.000002");
	expect(productVolume("3.5", "1", "1")).toBe("0.000004");
	expect(productVolume("5.5", "1", "1")).toBe("0.000006");
	expect(productVolume("6.5", "1", "1")).toBe("0.000007");
	expect(productVolume("100", "100", "100")).toBe("1");
	expect(productVolume("1000", "1000", "1000")).toBe("1000");
	expect(productVolume("", "20", "30")).toBeNull();
	expect(productVolume("NaN", "20", "30")).toBeNull();
	expect(productVolume("-1", "20", "30")).toBeNull();
});

test("empty logistics clear explicitly while independent volume survives serialization", () => {
	const draft = logisticsDraft(null);
	expect(parseLogisticsDraft(draft)).toEqual({ success: true, data: null });
	draft.product.volume = "0.123456";
	const parsed = parseLogisticsDraft(draft);
	expect(parsed.success).toBe(true);
	if (!parsed.success || parsed.data === null)
		throw new Error("Expected logistics");
	expect(parsed.data.product.volume).toBe("0.123456");
	expect(parsed.data.product.length).toBeNull();
	expect(logisticsDraft(parsed.data).product.volume).toBe("0.123456");
	draft.product.volume = "0.0000001";
	expect(parseLogisticsDraft(draft).success).toBe(false);
});
