import { expect, test } from "bun:test";
import { productCustoms } from "../src/products/product-customs.contracts";

test("customs preserve HS leading zeros and percentage decimal strings", () => {
	expect(
		productCustoms.parse({
			hsCode: " 0101210000 ",
			chineseName: " 名称 ",
			englishName: " Product ",
			rebateRate: "13.000001",
			vatRate: "0.000001",
		}),
	).toEqual({
		hsCode: "0101210000",
		chineseName: "名称",
		englishName: "Product",
		rebateRate: "13.000001",
		vatRate: "0.000001",
	});
	expect(productCustoms.parse({})).toEqual({
		hsCode: "",
		chineseName: "",
		englishName: "",
		rebateRate: null,
		vatRate: null,
	});
	expect(
		productCustoms.parse({ rebateRate: "0", vatRate: "100.000000" }).vatRate,
	).toBe("100.000000");
});

test("percentages reject invalid or out-of-range values without throwing on empty drafts", () => {
	for (const vatRate of [
		"",
		"NaN",
		"1e1",
		"-1",
		"100.000001",
		"13.1234567",
		13,
	])
		expect(productCustoms.safeParse({ vatRate }).success).toBe(false);
	expect(productCustoms.safeParse({ rebateRate: "100.000001" }).success).toBe(
		false,
	);
});

test("customs reject unknown fields, control characters and oversized text", () => {
	for (const value of [
		{ hidden: true },
		{ hsCode: 101210000 },
		{ hsCode: "x\0" },
		{ hsCode: "x".repeat(101) },
		{ chineseName: "x".repeat(501) },
		{ englishName: "x".repeat(501) },
	])
		expect(productCustoms.safeParse(value).success).toBe(false);
});
