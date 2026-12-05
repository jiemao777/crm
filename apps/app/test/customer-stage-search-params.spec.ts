import { expect, test } from "bun:test";
import { createSerializer } from "nuqs/server";
import { companiesSearchParams } from "../app/(app)/[slug]/companies/companies-search-params";

test("customer stage filters survive URLs independently of business types and unset values", () => {
	const serialize = createSerializer(companiesSearchParams.parsers);
	for (const customerStage of ["stage-id", "unassigned", "all"]) {
		const url = serialize({
			customerStage,
			businessType: "business-id",
			page: 3,
		});
		const restored = companiesSearchParams.load(url);
		const input = companiesSearchParams.toInput(restored);
		expect(input.customerStage).toBe(customerStage);
		expect(input.businessType).toBe("business-id");
		expect(input.page).toBe(3);
	}
	expect(
		companiesSearchParams.toInput(companiesSearchParams.load("")).customerStage,
	).toBe("all");
});
