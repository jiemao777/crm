import { expect, test } from "bun:test";
import {
	supplierBankInput,
	supplierQuoteInput,
	supplierSaveInput,
} from "./suppliers.contracts";

const base = {
	supplierId: "supplier",
	productId: "product",
	currency: "usd",
	priceUnit: "件",
	quoteDate: "2026-11-21",
};

test("报价保留十进制字符串并拒绝越界精度或无效日期", () => {
	expect(
		supplierQuoteInput.parse({
			...base,
			unitPrice: "123.123456",
			moq: "1.1234",
		}),
	).toMatchObject({
		unitPrice: "123.123456",
		moq: "1.1234",
		currency: "USD",
	});
	for (const unitPrice of [
		"10.1234567",
		"-1.22",
		"1e3",
		100,
		"1000000000000.00",
	])
		expect(supplierQuoteInput.safeParse({ ...base, unitPrice }).success).toBe(
			false,
		);
	expect(
		supplierQuoteInput.safeParse({
			...base,
			unitPrice: "1",
			validUntil: "2026-11-20",
		}).success,
	).toBe(false);
	expect(
		supplierQuoteInput.safeParse({
			...base,
			unitPrice: "1",
			quoteDate: "2026-02-30",
		}).success,
	).toBe(false);
});

test("供应商更新要求版本，银行账户新建要求账号", () => {
	const supplier = { code: "SUP-1", name: "供应商", status: "lead" };
	expect(
		supplierSaveInput.safeParse({ ...supplier, id: "supplier" }).success,
	).toBe(false);
	expect(
		supplierSaveInput.safeParse({ ...supplier, id: "supplier", version: 1 })
			.success,
	).toBe(true);
	const bank = { supplierId: "supplier", bankName: "测试银行" };
	expect(supplierBankInput.safeParse(bank).success).toBe(false);
	expect(
		supplierBankInput.safeParse({ ...bank, id: "bank", version: 1 }).success,
	).toBe(true);
});
