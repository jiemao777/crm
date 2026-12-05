import { expect, test } from "bun:test";
import {
	customerPoolRecentContactWhere,
	customerPoolRecentInquiryWhere,
} from "../src/companies/customer-pool-recent-contact";

test("pool communication filters keep permissions independent and include a bounded time range", () => {
	const now = new Date("2026-10-09T10:00:00Z");
	expect(customerPoolRecentContactWhere("actor", false, false, now)).toEqual({
		id: { in: [] },
	});
	const activity = customerPoolRecentContactWhere("actor", true, false, now);
	expect(activity).toHaveProperty("poolState", "PUBLIC");
	expect(activity).toHaveProperty("OR.0.activities.some.type.in", [
		"CALL",
		"MEETING",
	]);
	expect(activity).toHaveProperty("OR.0.activities.some.OR.0.occurredAt", {
		gte: new Date("2026-10-02T10:00:00Z"),
		lte: now,
	});
	expect(activity.OR).toHaveLength(1);
	const mail = customerPoolRecentContactWhere("actor", false, true, now);
	expect(mail.OR).toHaveLength(1);
	expect(mail).toHaveProperty(
		"OR.0.emailThreads.some.messages.some.deletedAt",
		null,
	);
	expect(mail).toHaveProperty("OR.0.emailThreads.some.messages.some.AND");
	expect(
		customerPoolRecentContactWhere("actor", true, true, now).OR,
	).toHaveLength(2);
});

test("recent pool inquiries require classified inbound readable mail within the window", () => {
	const now = new Date("2026-10-09T10:00:00Z");
	const filter = customerPoolRecentInquiryWhere("actor", now);
	expect(filter).toHaveProperty("poolState", "PUBLIC");
	expect(filter).toHaveProperty("emailThreads.some.category", "INQUIRY");
	expect(filter).toHaveProperty(
		"emailThreads.some.messages.some.direction",
		"INBOUND",
	);
	expect(filter).toHaveProperty(
		"emailThreads.some.messages.some.deletedAt",
		null,
	);
	expect(filter).toHaveProperty("emailThreads.some.messages.some.AND");
	expect(filter).toHaveProperty("emailThreads.some.messages.some.sentAt", {
		gte: new Date("2026-10-02T10:00:00Z"),
		lte: now,
	});
});
