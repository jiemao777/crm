import { describe, expect, test } from "bun:test";
import {
	customAttributesDraft,
	parseCustomAttributesDraft,
} from "../app/(app)/[slug]/products/product-custom-attributes-editor";

describe("custom attribute editing", () => {
	test("reopens ordered repeated names and exact values without transmitting UI identifiers", () => {
		const rows = [
			{ name: "Material", value: " Nomex\n " },
			{ name: "Material", value: "" },
		];
		expect(
			parseCustomAttributesDraft(customAttributesDraft(rows)),
		).toMatchObject({ success: true, data: rows });
	});
	test("ignores untouched rows but rejects an unnamed value", () => {
		expect(
			parseCustomAttributesDraft([{ id: "new", name: " ", value: "" }]),
		).toMatchObject({ success: true, data: [] });
		expect(
			parseCustomAttributesDraft([{ id: "new", name: "", value: " value " }])
				.success,
		).toBe(false);
	});
	test("preserves empty named values and clears all removed rows", () => {
		expect(
			parseCustomAttributesDraft([{ id: "new", name: " Empty ", value: "" }]),
		).toMatchObject({ success: true, data: [{ name: "Empty", value: "" }] });
		expect(parseCustomAttributesDraft([])).toMatchObject({
			success: true,
			data: [],
		});
	});
});
