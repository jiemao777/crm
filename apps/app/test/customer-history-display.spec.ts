import { expect, test } from "bun:test";
import {
	customerHistoryFieldLabel,
	customerHistoryFieldValue,
	customerHistoryKindLabel,
} from "../lib/customer-history-display";

test("classification changes read as a labelled field in both languages", () => {
	expect(customerHistoryFieldLabel("customerType", "zh")).toBe("客户分类");
	expect(customerHistoryFieldLabel("customerType", "en")).toBe(
		"Classification",
	);
	expect(customerHistoryFieldLabel("businessType", "zh")).toBe("客户类型");
});

test("stored classification values render as readable labels", () => {
	expect(customerHistoryFieldValue("customerType", "LEAD", "zh")).toBe(
		"潜在客户",
	);
	expect(customerHistoryFieldValue("customerType", "BUYER", "zh")).toBe("买家");
	expect(customerHistoryFieldValue("customerType", "DISTRIBUTOR", "en")).toBe(
		"Distributor",
	);
	expect(customerHistoryFieldValue("customerType", "AGENT", "zh")).toBe(
		"代理商",
	);
	expect(customerHistoryFieldValue("customerType", "CUSTOMER", "en")).toBe(
		"Customer",
	);
});

test("unknown values stay literal instead of inventing a label", () => {
	expect(customerHistoryFieldValue("customerType", "SUPPLIER", "zh")).toBe(
		"SUPPLIER",
	);
	expect(customerHistoryFieldLabel("unmappedField", "zh")).toBe(
		"unmappedField",
	);
	expect(customerHistoryFieldValue("name", "真实客户", "zh")).toBe("真实客户");
	expect(customerHistoryKindLabel("UNKNOWN_KIND", "zh")).toBe("UNKNOWN_KIND");
});

test("blank, list and product values keep their existing display rules", () => {
	expect(customerHistoryFieldValue("owner", null, "zh")).toBe("—");
	expect(customerHistoryFieldValue("groups", ["A", "B"], "zh")).toBe("A、B");
	expect(customerHistoryFieldValue("groups", [], "zh")).toBe("—");
	expect(
		customerHistoryFieldValue("mainProductCategoryIds", ["1"], "zh", [
			"食品及饮料 / 豆制品",
		]),
	).toBe("食品及饮料 / 豆制品");
	expect(customerHistoryKindLabel("COMPANY_EDIT", "zh")).toBe("编辑公司信息");
	expect(customerHistoryKindLabel("COMPANY_EDIT", "en")).toBe("Edited company");
});
