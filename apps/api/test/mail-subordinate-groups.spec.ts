import { expect, test } from "bun:test";
import {
	subordinateGroupsInput,
	subordinateThreadsInput,
} from "../src/google/mail-subordinates.contracts";

test("recent subordinate groups require a recent window and exclude failed snapshots", () => {
	expect(subordinateGroupsInput.safeParse({ folder: "all" }).success).toBe(
		false,
	);
	expect(
		subordinateGroupsInput.safeParse({
			folder: "all",
			recentDays: 7,
			sendState: "failed",
		}).success,
	).toBe(false);
	expect(
		subordinateGroupsInput.safeParse({
			folder: "all",
			recentDays: 7,
			recentTimeZone: "invalid-zone",
		}).success,
	).toBe(false);
	const input = subordinateGroupsInput.parse({
		folder: "all",
		recentDays: 7,
		recentTimeZone: "Asia/Shanghai",
		departmentId: "sales",
		cursor: "old-cursor",
		limit: 1,
	});
	expect(input.recentDays).toBe(7);
	expect(input.departmentId).toBe("sales");
	expect("cursor" in input).toBe(false);
	expect("limit" in input).toBe(false);
});

test("subordinate search accepts label and reply filters without accepting viewer or write scopes", () => {
	const input = subordinateThreadsInput.parse({
		folder: "all",
		labelIds: ["label"],
		labelMatch: "ANY",
		replyState: "unreplied",
		pinState: "pinned",
		readState: "unread",
		scope: "shared",
		state: "trash",
		mailOwnerIds: ["outsider"],
	});
	expect(input.labelIds).toEqual(["label"]);
	expect(input.replyState).toBe("unreplied");
	expect(input.pinState).toBe("pinned");
	for (const key of ["readState", "scope", "state", "mailOwnerIds"])
		expect(key in input).toBe(false);
});
