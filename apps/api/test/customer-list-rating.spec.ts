import { expect, test } from "bun:test";
import { companyListInput } from "../src/companies/companies.contracts";
import { customerListFilterWhere } from "../src/companies/customer-list-filter";

test("rating facet filters assigned and unassigned stars", () => {
	expect(
		customerListFilterWhere(companyListInput.parse({ rating: "5" })),
	).toMatchObject({ customerStarRating: 5 });
	expect(
		customerListFilterWhere(companyListInput.parse({ rating: "unassigned" })),
	).toMatchObject({ customerStarRating: null });
});

test("rating facet rejects unsupported values", () => {
	expect(companyListInput.safeParse({ rating: "0" }).success).toBe(false);
	expect(companyListInput.safeParse({ rating: "6" }).success).toBe(false);
	expect(companyListInput.safeParse({ rating: "five" }).success).toBe(false);
});
