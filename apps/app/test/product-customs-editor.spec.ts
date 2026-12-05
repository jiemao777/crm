import { describe, expect, test } from "bun:test";
import {
	customsDraft,
	formatCustomsRate,
	parseCustomsDraft,
} from "../app/(app)/[slug]/products/product-customs-editor";

describe("customs editing", () => {
	test("matches observed two decimal truncation without altering invalid or partial input", () => {
		expect(formatCustomsRate("13.12345678")).toBe("13.12");
		expect(formatCustomsRate("13.129")).toBe("13.12");
		for (const value of ["", "0", "1.", "-1", "NaN", "1e2"])
			expect(formatCustomsRate(value)).toBe(value);
	});
	test("preserves HS leading zeros and exact tax decimals on reopening", () => {
		const stored = {
			hsCode: "0101210000",
			chineseName: "测试",
			englishName: "Test",
			rebateRate: "13.000001",
			vatRate: "0.000001",
		};
		expect(parseCustomsDraft(customsDraft(stored))).toMatchObject({
			success: true,
			data: stored,
		});
	});
	test("clears all blank fields without converting absent taxes to zero", () => {
		expect(parseCustomsDraft(customsDraft(null))).toEqual({
			success: true,
			data: null,
		});
		expect(
			parseCustomsDraft({ ...customsDraft(null), hsCode: " 000001 " }),
		).toMatchObject({
			success: true,
			data: { hsCode: "000001", rebateRate: null, vatRate: null },
		});
	});
	test("rejects invalid rates before submission and allows an explicit zero", () => {
		for (const rate of ["-1", "100.000001", "0.0000001", "NaN", "1e2"])
			expect(
				parseCustomsDraft({ ...customsDraft(null), rebateRate: rate }).success,
			).toBe(false);
		expect(
			parseCustomsDraft({ ...customsDraft(null), rebateRate: "0" }),
		).toMatchObject({
			success: true,
			data: { rebateRate: "0", vatRate: null },
		});
	});
});
