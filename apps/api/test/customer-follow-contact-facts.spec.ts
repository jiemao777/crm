import { expect, test } from "bun:test";
import { customerConfiguredContactFacts } from "../src/companies/customer-follow-contact-facts";

test("contact facts classify selected events without broadening unavailable sources", () => {
	const since = new Date("2026-10-01T00:00:00Z");
	const until = new Date("2026-10-09T00:00:00Z");
	const result = customerConfiguredContactFacts(
		["refer_send_mail", "refer_receive_mail", "refer_contact_send_message"],
		since,
		until,
	);
	expect(result.unsupported).toEqual(["refer_contact_send_message"]);
	expect(result.where).toEqual({
		OR: (["OUTBOUND", "INBOUND"] as const).map((direction) => {
			const thread = {
				messages: { some: { direction, sentAt: { gte: since, lte: until } } },
			};
			return {
				OR: [
					{ emailThreads: { some: thread } },
					{ deals: { some: { emailThreads: { some: thread } } } },
				],
			};
		}),
	});
	expect(customerConfiguredContactFacts([], since, until).where).toEqual({
		id: { in: [] },
	});
	expect(
		customerConfiguredContactFacts(["refer_modified_data"], since, until).where,
	).toEqual({
		OR: [
			{
				historyEvents: {
					some: { kind: "COMPANY_EDIT", createdAt: { gte: since, lte: until } },
				},
			},
		],
	});
	expect(() => customerConfiguredContactFacts([], until, since)).toThrow(
		"时间范围",
	);
});
