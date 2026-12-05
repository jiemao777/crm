import { expect, test } from "bun:test";
import { companyCreateInput } from "../src/companies/companies.contracts";

test("a new customer can carry a country and city", () => {
	const parsed = companyCreateInput.parse({
		name: "  客户 A  ",
		country: "  美国  ",
		city: " 洛杉矶 ",
	});
	expect(parsed).toMatchObject({
		name: "客户 A",
		country: "美国",
		city: "洛杉矶",
	});
});

test("location fields stay optional and bounded", () => {
	const parsed = companyCreateInput.parse({ name: "客户 B" });
	expect(parsed.country).toBeUndefined();
	expect(parsed.city).toBeUndefined();
	expect(
		companyCreateInput.safeParse({ name: "客户 C", country: "x".repeat(101) })
			.success,
	).toBe(false);
	expect(
		companyCreateInput.safeParse({ name: "客户 C", country: null }).success,
	).toBe(true);
});

test("a new customer carries editable custom field values", () => {
	const parsed = companyCreateInput.parse({
		name: "客户 D",
		customFields: {
			"field-entry-date": "2026-10-21",
			"field-scope": "宠物益生菌",
		},
	});
	expect(parsed.customFields).toEqual({
		"field-entry-date": "2026-10-21",
		"field-scope": "宠物益生菌",
	});
	expect(
		companyCreateInput.parse({ name: "客户 E" }).customFields,
	).toBeUndefined();
	expect(
		companyCreateInput.safeParse({
			name: "客户 F",
			customFields: { "field-scope": "x".repeat(10001) },
		}).success,
	).toBe(false);
});
