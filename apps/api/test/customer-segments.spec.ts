import { expect, test } from "bun:test";
import {
	customerSegmentFilters,
	customerSegmentSaveInput,
} from "../src/companies/customer-segments.contracts";

test("saved segments retain supported predicates and use dynamic relative contact windows", () => {
	const filters = customerSegmentFilters.parse({
		q: " buyer ",
		scope: "followed",
		country: " China ",
		contactWindow: "last7days",
		tag: "personal-tag",
	});
	expect(filters.q).toBe("buyer");
	expect(filters.country).toBe("China");
	expect(filters.scope).toBe("followed");
	expect(filters.contactWindow).toBe("last7days");
	expect(filters.tag).toBe("personal-tag");
	expect("page" in filters).toBe(false);
});

test("saved segments reject pagination, arbitrary query fragments and excessive inputs", () => {
	for (const input of [
		{ page: 2 },
		{ OR: [{ ownerId: "other" }] },
		{ userId: "other" },
		{ q: "x".repeat(501) },
		{ country: "x".repeat(101) },
		{ scope: "other" },
	])
		expect(customerSegmentFilters.safeParse(input).success).toBe(false);
});

test("segment edits require a matching version input and never accept another owner", () => {
	expect(
		customerSegmentSaveInput.parse({ name: "  Buyers  ", filters: {} }).name,
	).toBe("Buyers");
	for (const input of [
		{ name: "Buyers", filters: {}, id: "saved" },
		{ name: "Buyers", filters: {}, version: 1 },
		{ name: "Buyers", filters: {}, userId: "other" },
		{ name: " ", filters: {} },
	])
		expect(customerSegmentSaveInput.safeParse(input).success).toBe(false);
	expect(
		customerSegmentSaveInput.safeParse({
			name: "Buyers",
			filters: {},
			id: "saved",
			version: 1,
		}).success,
	).toBe(true);
});
