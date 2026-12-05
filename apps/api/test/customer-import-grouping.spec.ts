import { expect, test } from "bun:test";
import { groupCustomerImportRows } from "../src/companies/customer-import-grouping";
import { previewCustomerImport } from "../src/companies/customer-import-preview";

const mapping = [
	"name",
	"domain",
	"contactFirstName",
	"contactEmail",
	"address",
].map((field, column) => ({ field, column }));

test("groups consistent company rows with distinct contacts while retaining row numbers", () => {
	const preview = previewCustomerImport({
		csv: "Name,Domain,Contact,Email,Address\nExample,example.test,First,first@example.test,Address\nExample,example.test,Second,second@example.test,Address\nNo domain,,Third,third@example.test,Other\nNo domain,,Fourth,fourth@example.test,Other",
		mapping,
	});
	expect(preview.valid).toBe(4);
	expect(preview.rows.map((row) => row.data?.groupRootRecordNumber)).toEqual([
		undefined,
		2,
		undefined,
		4,
	]);
	expect(preview.rows.map((row) => row.data?.contact?.firstName)).toEqual([
		"First",
		"Second",
		"Third",
		"Fourth",
	]);
	const regrouped = groupCustomerImportRows(
		preview.rows.map((row, index) =>
			index === 0 ? { ...row, valid: false, data: null } : row,
		),
	);
	expect(regrouped[1]?.data?.groupRootRecordNumber).toBeUndefined();
});

test("retains grouping validation while deferring identity duplicates to execution", () => {
	const preview = previewCustomerImport({
		csv: "Name,Domain,Contact,Email,Address\nExample,example.test,First,first@example.test,Address\nExample,example.test,Second,second@example.test,Conflict\nExample,example.test,Third,FIRST@example.test,Address\nOther,example.test,Fourth,fourth@example.test,Address\nExample,example.test,,,Address",
		mapping,
	});
	expect(preview.valid).toBe(3);
	expect(preview.rows[1]?.errors).toContain(
		"同一客户的公司信息不一致，请统一后重新预览",
	);
	expect(preview.rows[2]?.valid).toBe(true);
	expect(preview.rows[2]?.data?.groupRootRecordNumber).toBe(2);
	expect(preview.rows[3]?.valid).toBe(true);
	expect(preview.rows[3]?.data?.groupRootRecordNumber).toBeUndefined();
	expect(preview.rows[4]?.errors).toContain("同一客户的后续记录需要联系人信息");
});

test("rejects exact repeated records without discarding distinct contacts", () => {
	const preview = previewCustomerImport({
		csv: "Name,Domain,Contact,Email,Address\nExample,example.test,First,first@example.test,Address\nExample,example.test,First,FIRST@example.test,Address\nExample,example.test,Second,first@example.test,Address",
		mapping,
	});
	expect(preview.valid).toBe(2);
	expect(preview.rows[1]?.errors).toContain("文件中记录重复");
	expect(preview.rows[2]?.data?.groupRootRecordNumber).toBe(2);
});
