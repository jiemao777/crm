import { expect, test } from "bun:test";
import {
	customerExportCsv,
	customerExportInput,
} from "../src/companies/customer-export.contracts";
import type { CustomerFieldSnapshot } from "../src/companies/customer-field-transfer";
import { previewCustomerImport } from "../src/companies/customer-import-preview";

const fields: CustomerFieldSnapshot[] = [
	{ id: "tier", name: "等级 Tier", type: "TEXT", required: true, version: 1 },
	{ id: "seats", name: "数量", type: "NUMBER", required: false, version: 1 },
	{ id: "renewal", name: "日期", type: "DATE", required: false, version: 1 },
];
const mapping = [
	{ column: 0, field: "name" },
	{ column: 1, field: "custom_tier" },
	{ column: 2, field: "custom_seats" },
	{ column: 3, field: "custom_renewal" },
];

test("custom CSV columns retain IDs, values and formula-safe user-defined headings", () => {
	expect(
		customerExportInput.parse({
			ids: ["one"],
			columns: ["custom_tier", "name"],
		}).columns,
	).toEqual(["custom_tier", "name"]);
	for (const column of ["custom_", "custom_../x", "custom_x.y", "forged"])
		expect(
			customerExportInput.safeParse({ ids: ["one"], columns: [column] })
				.success,
		).toBe(false);
	const csv = customerExportCsv(
		[
			{
				name: "测试客户",
				country: null,
				industry: null,
				website: null,
				phone: null,
				custom_tier: '=HYPERLINK("x")\n备注',
				custom_seats: 0,
			},
		],
		["custom_tier", "custom_seats", "name"],
		"en",
		{ custom_tier: "=危险列", custom_seats: "原始数量" },
	);
	expect(csv).toStartWith('\uFEFF"\'=危险列","原始数量","Customer name"');
	expect(csv).toContain('"\'=HYPERLINK(""x"")\n备注","0","测试客户"');
});

test("import validates typed custom values per row and retains unmapped required fields", () => {
	const preview = previewCustomerImport(
		{
			csv: "Name,Tier,Seats,Renewal\nGood, gold ,42,2028-02-29\nBad number,gold,NaN,2028-02-29\nBad date,gold,1,2026-02-30\nMissing,,2,2026-01-01",
			mapping,
		},
		undefined,
		true,
		fields,
	);
	expect(preview.valid).toBe(1);
	expect(preview.rows[0]?.data?.customFields).toEqual({
		tier: "gold",
		seats: 42,
		renewal: "2028-02-29",
	});
	expect(preview.rows[0]?.data?.customFieldDefinitions).toEqual(fields);
	expect(preview.rows[1]?.errors.join()).toContain("数字");
	expect(preview.rows[2]?.errors.join()).toContain("日期");
	expect(preview.rows[3]?.errors.join()).toContain("必填");
	expect(
		previewCustomerImport(
			{
				csv: "Name\nMissing required",
				mapping: [{ column: 0, field: "name" }],
			},
			undefined,
			true,
			fields,
		).valid,
	).toBe(0);
	expect(
		previewCustomerImport(
			{
				csv: `Name,Tier\nLong,${"x".repeat(501)}`,
				mapping: mapping.slice(0, 2),
			},
			undefined,
			true,
			fields,
		).rows[0]?.errors.join(),
	).toContain("500");
	expect(() =>
		previewCustomerImport(
			{
				csv: "Name,Tier\nOne,x",
				mapping: [
					{ column: 0, field: "name" },
					{ column: 1, field: "custom_hidden" },
				],
			},
			undefined,
			true,
			fields,
		),
	).toThrow("不存在或已隐藏");
});
