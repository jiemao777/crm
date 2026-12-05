import { expect, test } from "bun:test";
import { customerBulkFollowUpInput } from "../src/companies/customer-bulk-follow-up.contracts";
import { dealListInput } from "../src/deals/deals.contracts";

const request = () => ({
	requestId: crypto.randomUUID(),
	companyIds: ["company-a", "company-b"],
	body: "跟进内容",
});

test("accepts one follow-up contact per customer", () => {
	const parsed = customerBulkFollowUpInput.parse({
		...request(),
		contacts: [
			{ companyId: "company-a", contactId: "contact-1" },
			{ companyId: "company-b", contactId: "contact-2" },
		],
	});
	expect(parsed.contacts).toEqual([
		{ companyId: "company-a", contactId: "contact-1" },
		{ companyId: "company-b", contactId: "contact-2" },
	]);
	expect(customerBulkFollowUpInput.parse(request()).contacts).toEqual([]);
});

test("rejects two contacts for the same customer and unknown contact keys", () => {
	expect(
		customerBulkFollowUpInput.safeParse({
			...request(),
			contacts: [
				{ companyId: "company-a", contactId: "contact-1" },
				{ companyId: "company-a", contactId: "contact-2" },
			],
		}).success,
	).toBe(false);
	expect(
		customerBulkFollowUpInput.safeParse({
			...request(),
			contacts: [
				{ companyId: "company-a", contactId: "contact-1", name: "Nope" },
			],
		}).success,
	).toBe(false);
});

test("keeps the customer list filtered by inquiry owner", () => {
	expect(dealListInput.parse({ companyId: "company-a" }).companyId).toBe(
		"company-a",
	);
	expect(dealListInput.parse({}).companyId).toBeUndefined();
	expect(dealListInput.safeParse({ companyId: "" }).success).toBe(false);
});
