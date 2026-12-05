import { expect, test } from "bun:test";
import { defaultMailPreferences } from "@crm/db/mail-preferences";
import { hashKey } from "@tanstack/react-query";
import { mailListInput } from "../lib/mail-list-input";
import { emptyMailSearch } from "../lib/mail-search";

test("navigation prefetch shares the inbox query key and saved display preferences", () => {
	const preferences = {
		...defaultMailPreferences(),
		aggregateMail: false,
		pageSize: 25 as const,
		timeZone: "America/Los_Angeles",
	};
	const prefetched = mailListInput(preferences);
	const opened = mailListInput(preferences, {
		folder: "inbox",
		mailboxAccountId: undefined,
		scope: "mine",
		search: "",
		filters: emptyMailSearch,
		view: "all",
		link: "all",
		correspondence: "all",
		category: "all",
	});
	expect(hashKey([prefetched])).toBe(hashKey([opened]));
	expect(prefetched.limit).toBe(25);
	expect(prefetched.aggregate).toBe(false);
	expect(prefetched.state).toBe("active");
	expect(prefetched.scope).toBe("mine");
});

test("filtered and shared mail keep separate cache keys and timezone boundaries", () => {
	const preferences = {
		...defaultMailPreferences(),
		timeZone: "America/Los_Angeles",
	};
	const inbox = mailListInput(preferences);
	const filtered = mailListInput(preferences, {
		folder: "crm-trash",
		mailboxAccountId: "shared-account",
		scope: "shared",
		search: "  invoice  ",
		filters: { ...emptyMailSearch, after: "2026-11-16", before: "2026-11-16" },
		view: "unread",
		link: "linked",
		correspondence: "CUSTOMER",
	});
	expect(hashKey([inbox])).not.toBe(hashKey([filtered]));
	expect(filtered).toMatchObject({
		folder: "all",
		state: "trash",
		scope: "shared",
		mailboxAccountId: "shared-account",
		q: "invoice",
		unreadOnly: true,
		link: "linked",
		correspondence: "CUSTOMER",
		after: "2026-11-16T08:00:00.000Z",
		before: "2026-11-17T08:00:00.000Z",
	});
});

test("separate bulk-mail placement only excludes bulk from sent mail", () => {
	const preferences = {
		...defaultMailPreferences(),
		bulkMailPlacement: "separate" as const,
	};
	expect(mailListInput(preferences, { folder: "sent" }).excludeBulk).toBe(true);
	expect(mailListInput(preferences).excludeBulk).toBeUndefined();
	expect(mailListInput(preferences, { folder: "bulk" })).toMatchObject({
		folder: "all",
		bulkOnly: true,
		excludeBulk: undefined,
	});
});
