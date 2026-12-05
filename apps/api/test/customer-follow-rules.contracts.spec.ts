import { expect, test } from "bun:test";
import {
	CUSTOMER_CONTACT_EVENTS,
	CUSTOMER_FOLLOW_EVENT_LABELS,
	CUSTOMER_FOLLOW_UP_EVENTS,
} from "@crm/db/customer-follow-rules";
import { customerFollowRulesSaveInput } from "../src/companies/customer-follow-rules.contracts";

test("contact and follow-up settings validate independent event lists", () => {
	expect(CUSTOMER_CONTACT_EVENTS).toHaveLength(11);
	expect(CUSTOMER_FOLLOW_UP_EVENTS).toHaveLength(4);
	for (const section of ["CONTACT", "FOLLOW_UP"] as const) {
		const events =
			section === "CONTACT"
				? [...CUSTOMER_CONTACT_EVENTS]
				: [...CUSTOMER_FOLLOW_UP_EVENTS];
		expect(
			customerFollowRulesSaveInput.parse({ section, version: 1, events })
				.events,
		).toEqual(events);
		expect(
			customerFollowRulesSaveInput.safeParse({
				section,
				version: 1,
				events: [events[0], events[0]],
			}).success,
		).toBe(false);
		for (const event of events) {
			expect(CUSTOMER_FOLLOW_EVENT_LABELS[event].zh.length).toBeGreaterThan(0);
			expect(CUSTOMER_FOLLOW_EVENT_LABELS[event].en.length).toBeGreaterThan(0);
		}
	}
	expect(
		customerFollowRulesSaveInput.safeParse({
			section: "CONTACT",
			version: 1,
			events: ["refer_follow_remark"],
		}).success,
	).toBe(false);
	expect(
		customerFollowRulesSaveInput.safeParse({
			section: "FOLLOW_UP",
			version: 1,
			events: ["refer_remark"],
		}).success,
	).toBe(false);
	expect(
		customerFollowRulesSaveInput.safeParse({
			section: "CONTACT",
			version: 0,
			events: [],
		}).success,
	).toBe(false);
	expect(
		customerFollowRulesSaveInput.safeParse({
			section: "CONTACT",
			version: 1,
			events: [],
			role: "admin",
		}).success,
	).toBe(false);
});
