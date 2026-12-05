import { expect, test } from "bun:test";
import { customerConfiguredFollowUpFacts } from "../src/companies/customer-follow-up-facts";

test("follow-up facts distinguish outgoing communication and retain unavailable event identities", () => {
	const since = new Date("2026-10-01T00:00:00Z");
	const until = new Date("2026-10-09T00:00:00Z");
	const facts = customerConfiguredFollowUpFacts(
		[
			"refer_follow_send_mail",
			"refer_follow_contact_send_message",
			"refer_follow_edm",
		],
		since,
		until,
	);
	expect(facts.unsupported).toEqual([
		"refer_follow_contact_send_message",
		"refer_follow_edm",
	]);
	expect(facts.where).toHaveProperty(
		"OR.0.OR.0.emailThreads.some.messages.some.direction",
		"OUTBOUND",
	);
	expect(facts.where).toHaveProperty(
		"OR.0.OR.1.deals.some.emailThreads.some.messages.some.direction",
		"OUTBOUND",
	);
	expect(customerConfiguredFollowUpFacts([], since, until).where).toEqual({
		id: { in: [] },
	});
});
