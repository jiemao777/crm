import { expect, test } from "bun:test";
import { withAccess } from "../src/access/access-context";
import { customerPoolRecordedCommunicationWhere } from "../src/companies/customer-pool-contact-facts";

test("internal pool communication facts remain independent of the viewer's denied mail scopes", () => {
	const since = new Date("2026-10-01T00:00:00Z");
	const until = new Date("2026-10-09T00:00:00Z");
	const baseline = customerPoolRecordedCommunicationWhere(since, until);
	const restricted = withAccess(
		{
			userId: "restricted",
			grants: [],
			scopes: {
				Activity: { id: { in: [] } },
				EmailThread: { id: { in: [] } },
				EmailMessage: { id: { in: [] } },
			},
		},
		() => customerPoolRecordedCommunicationWhere(since, until),
	);
	expect(restricted).toEqual(baseline);
	expect(JSON.stringify(restricted)).not.toContain('"in":[]');
});
test("pool communication facts reject invalid or reversed windows without silently weakening a query", () => {
	const now = new Date("2026-10-09T00:00:00Z");
	for (const [since, until] of [
		[new Date(NaN), now],
		[now, new Date(NaN)],
		[new Date(now.getTime() + 1), now],
	])
		expect(() =>
			customerPoolRecordedCommunicationWhere(since!, until!),
		).toThrow();
	expect(() => customerPoolRecordedCommunicationWhere(now, now)).not.toThrow();
});
