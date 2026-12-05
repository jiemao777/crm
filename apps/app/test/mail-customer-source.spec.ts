import { describe, expect, test } from "bun:test";
import { mailCustomerSourceText } from "../lib/mail-customer-source";
import { parseLeadText } from "../lib/parse-lead";

const customerEmail = "buyer@example.test";

describe("mail customer source text", () => {
	test("keeps the first customer inquiry ahead of later mail when opening a sent reply", () => {
		const inquiry = "Name: Nora Bell\nMobile: 2025550147\nProduct: Glass jars";
		const later = "Can you confirm lead time?";
		const source = mailCustomerSourceText(
			[
				{
					direction: "OUTBOUND",
					fromEmail: "sales@example.test",
					body: "Thanks for your inquiry. Mobile: 2025550188",
				},
				{
					direction: "INBOUND",
					fromEmail: customerEmail,
					snippet: later,
				},
				{
					direction: "INBOUND",
					fromEmail: "colleague@example.test",
					body: "Internal note",
				},
				{
					direction: "INBOUND",
					fromEmail: "Buyer@Example.Test",
					body: inquiry,
				},
			],
			customerEmail,
			"Thanks for your inquiry.",
		);
		expect(source).toBe(`${inquiry}\n\n${later}`);
		expect(parseLeadText(source).phone).toBe("2025550147");
	});

	test("keeps the original inquiry when later messages exceed the input limit", () => {
		const inquiry = "Mobile: 2025550147";
		const source = mailCustomerSourceText(
			[
				{
					direction: "INBOUND",
					fromEmail: customerEmail,
					body: "x".repeat(10_000),
				},
				{ direction: "INBOUND", fromEmail: customerEmail, body: inquiry },
			],
			customerEmail,
		);
		expect(source.startsWith(inquiry)).toBe(true);
		expect(source).toHaveLength(10_000);
	});

	test("keeps the editable initial text when the available mail has no customer source", () => {
		expect(mailCustomerSourceText([], customerEmail, "Displayed mail")).toBe(
			"Displayed mail",
		);
	});
});
