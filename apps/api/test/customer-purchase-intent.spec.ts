import { expect, test } from "bun:test";
import {
	companyCreateInput,
	companyUpdateArgs,
	customerPurchaseIntentInput,
} from "../src/companies/companies.contracts";

test("purchase intent is independent from product interest and accepts only four explicit grades or clearing", () => {
	for (const value of ["UNKNOWN", "LOW", "MEDIUM", "HIGH", null] as const)
		expect(customerPurchaseIntentInput.parse(value)).toBe(value);
	for (const value of ["steel", "", 0, "medium"])
		expect(customerPurchaseIntentInput.safeParse(value).success).toBe(false);
	expect(
		companyCreateInput.parse({
			name: "Customer",
			productInterest: "steel",
			purchaseIntent: "HIGH",
		}),
	).toMatchObject({ productInterest: "steel", purchaseIntent: "HIGH" });
	expect(
		companyUpdateArgs.parse({ id: "customer", data: { purchaseIntent: null } })
			.data,
	).toEqual({ purchaseIntent: null });
	expect(
		companyCreateInput.parse({ name: "Customer" }).purchaseIntent,
	).toBeUndefined();
});
