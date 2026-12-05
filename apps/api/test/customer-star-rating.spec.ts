import { expect, test } from "bun:test";
import {
	companyCreateInput,
	companyUpdateArgs,
} from "../src/companies/companies.contracts";

test("customer star rating keeps legacy customer level separate and validates the five ratings", () => {
	for (const customerStarRating of [null, 1, 2, 3, 4, 5]) {
		const input = companyCreateInput.parse({
			name: "Test",
			customerStarRating,
			customerLevel: "A",
		});
		expect(input.customerStarRating).toBe(customerStarRating);
		expect(input.customerLevel).toBe("A");
	}
	for (const customerStarRating of [0, 6, -1, 2.5, "5", "A"])
		expect(
			companyUpdateArgs.safeParse({ id: "a", data: { customerStarRating } })
				.success,
		).toBe(false);
	expect(
		companyUpdateArgs.parse({ id: "a", data: {} }).data.customerStarRating,
	).toBeUndefined();
	expect(
		companyUpdateArgs.parse({ id: "a", data: { customerStarRating: null } })
			.data.customerStarRating,
	).toBeNull();
});
