import { expect, test } from "bun:test";
import {
	customerRecycleRestoreManyInput,
	customerRecycleTransitionInput,
} from "../src/companies/customer-recycle.contracts";

test("recycle request identifiers match persisted version-four receipt identities", () => {
	const input = {
		companyId: "fixture",
		requestId: "c2256bca-7c04-4c67-8aac-ce55727edb0b",
		expectedVersion: 1,
	};
	expect(customerRecycleTransitionInput.safeParse(input).success).toBe(true);
	for (const requestId of [
		input.requestId.toUpperCase(),
		"c2256bca-7c04-1c67-8aac-ce55727edb0b",
		"invalid",
	])
		expect(
			customerRecycleTransitionInput.safeParse({ ...input, requestId }).success,
		).toBe(false);
	expect(
		customerRecycleRestoreManyInput.safeParse({
			items: [input, { ...input, companyId: "second" }],
		}).success,
	).toBe(false);
	expect(
		customerRecycleRestoreManyInput.safeParse({
			items: [
				input,
				{ ...input, requestId: "d2256bca-7c04-4c67-8aac-ce55727edb0b" },
			],
		}).success,
	).toBe(false);
});
