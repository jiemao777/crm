import { expect, test } from "bun:test";
import { activityCreateInput } from "../src/activities/activities.contracts";

const base = { companyId: "company-a", type: "NOTE" as const, body: "跟进" };

test("accepts linked email ids and removes duplicates", () => {
	const parsed = activityCreateInput.parse({
		...base,
		emailMessageIds: ["message-1", "message-2", "message-1"],
	});
	expect(parsed.emailMessageIds).toEqual(["message-1", "message-2"]);
	expect(activityCreateInput.parse(base).emailMessageIds).toBeUndefined();
});

test("caps linked emails at twenty", () => {
	const ids = Array.from({ length: 21 }, (_, index) => `message-${index}`);
	expect(
		activityCreateInput.safeParse({ ...base, emailMessageIds: ids }).success,
	).toBe(false);
	expect(
		activityCreateInput.safeParse({
			...base,
			emailMessageIds: ids.slice(0, 20),
		}).success,
	).toBe(true);
});

test("rejects blank email ids", () => {
	expect(
		activityCreateInput.safeParse({ ...base, emailMessageIds: [" "] }).success,
	).toBe(false);
});
