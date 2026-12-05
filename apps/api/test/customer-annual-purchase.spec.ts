import { expect, test } from "bun:test";
import { CUSTOMER_ANNUAL_PURCHASE_BANDS } from "@crm/db/customer-fields";
import {
	companyCreateInput,
	companyUpdateArgs,
	customerAnnualPurchaseBandInput,
} from "../src/companies/companies.contracts";

test("annual purchasing uses explicit bands and distinguishes not set from no purchases", () => {
	expect(CUSTOMER_ANNUAL_PURCHASE_BANDS).toHaveLength(12);
	for (const value of CUSTOMER_ANNUAL_PURCHASE_BANDS)
		expect(customerAnnualPurchaseBandInput.parse(value)).toBe(value);
	expect(customerAnnualPurchaseBandInput.parse(null)).toBeNull();
	for (const value of [1000, "1000", "USD", "", "HIGH"])
		expect(customerAnnualPurchaseBandInput.safeParse(value).success).toBe(
			false,
		);
	expect(
		companyCreateInput.parse({
			name: "Customer",
			annualPurchaseBand: "NONE",
			purchaseIntent: "HIGH",
			productInterest: "steel",
		}),
	).toMatchObject({
		annualPurchaseBand: "NONE",
		purchaseIntent: "HIGH",
		productInterest: "steel",
	});
	expect(
		companyUpdateArgs.parse({
			id: "customer",
			data: { annualPurchaseBand: null },
		}).data,
	).toEqual({ annualPurchaseBand: null });
	expect(
		companyCreateInput.parse({ name: "Customer" }).annualPurchaseBand,
	).toBeUndefined();
});
