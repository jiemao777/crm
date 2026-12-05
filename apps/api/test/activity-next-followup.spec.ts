import { expect, test } from "bun:test";
import { activityCreateInput } from "../src/activities/activities.contracts";

const base = { companyId: "company-a", type: "NOTE" as const, body: "跟进" };

test("accepts a next follow-up date with a timezone", () => {
	const parsed = activityCreateInput.parse({
		...base,
		nextFollowUp: { date: "2026-11-01", timezone: "Asia/Shanghai" },
	});
	expect(parsed.nextFollowUp?.date).toBe("2026-11-01");
});

test("rejects a follow-up time range that ends before it starts", () => {
	expect(
		activityCreateInput.safeParse({
			...base,
			nextFollowUp: {
				date: "2026-11-01",
				startsAt: "2026-11-01T09:00:00.000Z",
				endsAt: "2026-11-01T08:00:00.000Z",
				timezone: "Asia/Shanghai",
			},
		}).success,
	).toBe(false);
	expect(
		activityCreateInput.safeParse({
			...base,
			nextFollowUp: {
				date: "2026-11-01",
				startsAt: "2026-11-01T09:00:00.000Z",
				timezone: "Asia/Shanghai",
			},
		}).success,
	).toBe(false);
});

test("rejects an unknown timezone and keeps the field optional", () => {
	expect(
		activityCreateInput.safeParse({
			...base,
			nextFollowUp: { date: "2026-11-01", timezone: "Mars/Olympus" },
		}).success,
	).toBe(false);
	expect(activityCreateInput.parse(base).nextFollowUp).toBeUndefined();
	expect(
		activityCreateInput.parse({ ...base, nextFollowUp: null }).nextFollowUp,
	).toBeNull();
});
