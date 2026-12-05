import { expect, test } from "bun:test";
import {
	createDesktopMailObserver,
	type DesktopMailFeed,
	type DesktopMailPage,
} from "../app/(app)/[slug]/mail/mail-desktop-observer";

function feed(ids: string[] = []): DesktopMailFeed {
	return {
		userId: "desktop-fixture",
		preferenceVersion: 1,
		feeds: {
			newMail: {
				startedAt: "2030-01-01T00:00:00.000Z",
				nextAfter: "2030-01-01T00:00:05.000Z",
				nextAfterId: null,
				hasMore: false,
				items: ids.map((id) => ({ id })),
			},
			pendingMail: null,
			sendFailure: null,
		},
	};
}

test("a failing desktop notification does not prevent other kinds and retries only the failed cursor", async () => {
	const current = feed();
	current.feeds.pendingMail = { ...current.feeds.newMail!, items: [] };
	current.feeds.sendFailure = { ...current.feeds.newMail!, items: [] };
	let failing = true;
	const shown: string[] = [];
	const reads: unknown[] = [];
	const observer = createDesktopMailObserver({
		userId: "desktop-fixture",
		permitted: () => true,
		read: async (input) => {
			reads.push(structuredClone(input));
			return current;
		},
		show: ({ kind }) => {
			if (kind === "newMail" && failing)
				throw Error("owned notification failure");
			shown.push(kind);
			return { close: () => {} };
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		const baseline = structuredClone(reads[0]);
		for (const kind of ["newMail", "pendingMail", "sendFailure"] as const) {
			current.feeds[kind] = {
				...current.feeds[kind]!,
				nextAfter: "2030-01-01T00:00:10.000Z",
				items: [{ id: kind }],
			};
		}
		await observer.refresh();
		expect(shown).toEqual(["pendingMail", "sendFailure"]);
		expect(observer.getSnapshot()).toBe("unavailable");
		await observer.refresh();
		expect(shown).toEqual(["pendingMail", "sendFailure"]);
		expect(reads[2]).toMatchObject({
			newMail: { after: "2030-01-01T00:00:05.000Z" },
			pendingMail: { after: "2030-01-01T00:00:10.000Z" },
			sendFailure: { after: "2030-01-01T00:00:10.000Z" },
		});
		expect(baseline).toEqual({});
		failing = false;
		await observer.refresh();
		expect(shown).toEqual(["pendingMail", "sendFailure", "newMail"]);
		expect(observer.getSnapshot()).toBe("watching");
		await observer.refresh();
		expect(shown).toHaveLength(3);
	} finally {
		stop();
	}
});

test("desktop mail closes notifications and clears windows on account or browser permission changes", async () => {
	let current = feed();
	let permitted = true;
	let reads = 0;
	let shown = 0;
	let closed = 0;
	const windows: unknown[] = [];
	const observer = createDesktopMailObserver({
		userId: "desktop-fixture",
		permitted: () => permitted,
		read: async (input) => {
			reads++;
			windows.push(structuredClone(input));
			return current;
		},
		show: () => {
			shown++;
			return { close: () => closed++ };
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		current = feed(["own-event"]);
		await observer.refresh();
		expect(shown).toBe(1);
		current = { ...feed(["foreign-event"]), userId: "another-user" };
		await observer.refresh();
		expect(shown).toBe(1);
		expect(closed).toBe(1);
		current = feed();
		await observer.refresh();
		expect(windows.at(-1)).toEqual({});
		const beforeDenied = reads;
		permitted = false;
		await observer.refresh();
		expect(reads).toBe(beforeDenied);
		expect(observer.getSnapshot()).toBe("permission-required");
	} finally {
		stop();
	}
});

test("desktop mail retries constructor failure without consuming the delivery cursor", async () => {
	let current = feed();
	let attempts = 0;
	const windows: unknown[] = [];
	const observer = createDesktopMailObserver({
		userId: "desktop-fixture",
		permitted: () => true,
		read: async (input) => {
			windows.push(structuredClone(input));
			return current;
		},
		show: () => {
			attempts++;
			if (attempts === 1) throw new Error("notification unavailable");
			return { close: () => {} };
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		current = feed(["pending"]);
		await observer.refresh();
		expect(observer.getSnapshot()).toBe("unavailable");
		await observer.refresh();
		expect(windows[2]).toEqual(windows[1]);
		expect(attempts).toBe(2);
		await observer.refresh();
		expect(attempts).toBe(2);
	} finally {
		stop();
	}
});

test("desktop mail recovers a failed read only after a fresh authorized response", async () => {
	let reads = 0;
	let shown = 0;
	const observer = createDesktopMailObserver({
		userId: "desktop-fixture",
		permitted: () => true,
		read: async () => {
			reads++;
			if (reads === 2) throw new Error("network unavailable");
			return reads === 1 ? feed() : feed(["arrived-during-gap"]);
		},
		show: () => {
			shown++;
			return { close: () => {} };
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		await observer.refresh();
		expect(shown).toBe(0);
		await observer.refresh();
		expect(reads).toBe(3);
		expect(shown).toBe(1);
	} finally {
		stop();
	}
});

test("new mail delivers one notice per arrival with sender content and keeps earlier ones", async () => {
	const page: DesktopMailPage = {
		startedAt: "2030-01-01T00:00:00.000Z",
		nextAfter: "2030-01-01T00:00:05.000Z",
		nextAfterId: null,
		hasMore: false,
		items: [],
	};
	const current: DesktopMailFeed = {
		userId: "desktop-fixture",
		preferenceVersion: 1,
		unread: 0,
		feeds: { newMail: page, pendingMail: null, sendFailure: null },
	};
	const notices: {
		kind: string;
		count: number;
		unread: number;
		items: unknown[];
	}[] = [];
	const closed: string[] = [];
	const observer = createDesktopMailObserver({
		userId: "desktop-fixture",
		permitted: () => true,
		read: async () => current,
		show: ({ kind, count, unread, items }) => {
			const key = `${kind}:${items.map((item) => item.id).join(",")}`;
			notices.push({ kind, count, unread, items });
			return { close: () => closed.push(key) };
		},
		stackLimit: 2,
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		current.unread = 21;
		page.items = [
			{
				id: "one",
				threadId: "thread-one",
				fromEmail: "jack@pangoogroup.com",
				fromName: null,
				subject: "Nitrifying Bacteria",
			},
			{
				id: "two",
				threadId: "thread-two",
				fromEmail: "buyer@example.test",
				fromName: "内存客户",
				subject: null,
			},
		];
		await observer.refresh();
		expect(notices).toHaveLength(1);
		expect(notices[0]).toMatchObject({ kind: "newMail", count: 2, unread: 21 });
		expect(notices[0]?.items).toEqual(page.items);
		expect(closed).toEqual([]);
		page.items = [{ id: "three", fromEmail: "third@example.test" }];
		await observer.refresh();
		expect(notices).toHaveLength(2);
		expect(notices[1]).toMatchObject({ count: 1 });
		expect(closed).toEqual([]);
		page.items = [{ id: "four", fromEmail: "fourth@example.test" }];
		await observer.refresh();
		expect(notices).toHaveLength(3);
		expect(closed).toEqual(["newMail:one,two"]);
	} finally {
		stop();
	}
});

test("attention notifications replace the previous notice instead of stacking", async () => {
	const page: DesktopMailPage = {
		startedAt: "2030-01-01T00:00:00.000Z",
		nextAfter: "2030-01-01T00:00:05.000Z",
		nextAfterId: null,
		hasMore: false,
		items: [],
	};
	const current: DesktopMailFeed = {
		userId: "desktop-fixture",
		preferenceVersion: 1,
		feeds: { newMail: null, pendingMail: page, sendFailure: null },
	};
	const closed: string[] = [];
	let shown = 0;
	const observer = createDesktopMailObserver({
		userId: "desktop-fixture",
		permitted: () => true,
		read: async () => current,
		show: ({ kind }) => {
			shown++;
			return { close: () => closed.push(kind) };
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		page.items = [{ id: "first-thread:2030-01-01T00:00:06.000Z" }];
		await observer.refresh();
		expect(shown).toBe(1);
		page.items = [{ id: "second-thread:2030-01-01T00:00:07.000Z" }];
		await observer.refresh();
		expect(shown).toBe(2);
		expect(closed).toEqual(["pendingMail"]);
	} finally {
		stop();
	}
});
