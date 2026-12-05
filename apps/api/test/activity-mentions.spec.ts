import { expect, test } from "bun:test";
import { activityCreateInput } from "../src/activities/activities.contracts";

test("mentions are de-duplicated and optional", () => {
	const parsed = activityCreateInput.parse({
		type: "NOTE",
		body: "跟进",
		companyId: "company-1",
		mentionUserIds: ["user-1", "user-1", "user-2"],
	});
	expect(parsed.mentionUserIds).toEqual(["user-1", "user-2"]);
	expect(
		activityCreateInput.parse({
			type: "NOTE",
			body: "跟进",
			companyId: "company-1",
		}).mentionUserIds,
	).toBeUndefined();
});

test("mention list is bounded to twenty members", () => {
	const many = Array.from({ length: 21 }, (_, index) => `user-${index}`);
	expect(
		activityCreateInput.safeParse({
			type: "NOTE",
			body: "跟进",
			companyId: "company-1",
			mentionUserIds: many,
		}).success,
	).toBe(false);
});
