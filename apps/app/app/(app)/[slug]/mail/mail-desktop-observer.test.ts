import { expect, test } from "bun:test";
import {
	createDesktopMailObserver,
	type DesktopMailFeed,
} from "./mail-desktop-observer";

function feed(id: string, version = 1): DesktopMailFeed {
	return {
		userId: "owner",
		preferenceVersion: version,
		feeds: {
			newMail: {
				startedAt: "2026-10-08T00:00:00Z",
				nextAfter: "2026-10-08T00:01:00Z",
				nextAfterId: null,
				hasMore: false,
				items: [{ id }],
			},
			pendingMail: null,
			sendFailure: null,
		},
	};
}

test("read failures close notifications and authorized recovery retains the delivery cursor", async () => {
	let fail = false;
	let current = feed("initial");
	let shown = 0;
	let closed = 0;
	const windows: unknown[] = [];
	const observer = createDesktopMailObserver({
		userId: "owner",
		permitted: () => true,
		read: async (input) => {
			windows.push(structuredClone(input));
			if (fail) throw new Error("Access unavailable");
			return current;
		},
		show: () => {
			shown++;
			return {
				close: () => {
					closed++;
				},
			};
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		current = feed("new");
		await observer.refresh();
		expect(shown).toBe(1);
		fail = true;
		await observer.refresh();
		expect(closed).toBe(1);
		expect(observer.getSnapshot()).toBe("unavailable");
		fail = false;
		current = feed("during-outage");
		await observer.refresh();
		expect(windows.at(-1)).toEqual(windows.at(-2));
		expect(shown).toBe(2);
	} finally {
		stop();
	}
});

test("initial and repeated items stay silent; new items close on preference change", async () => {
	let current = feed("old");
	let shown = 0;
	let closed = 0;
	const observer = createDesktopMailObserver({
		userId: "owner",
		permitted: () => true,
		read: async () => current,
		show: () => {
			shown++;
			return {
				close: () => {
					closed++;
				},
			};
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		expect(shown).toBe(0);
		current = feed("new");
		await observer.refresh();
		await observer.refresh();
		expect(shown).toBe(1);
		current = feed("other", 2);
		await observer.refresh();
		expect(shown).toBe(1);
		expect(closed).toBe(1);
	} finally {
		stop();
	}
});

test("late responses after unmount cannot display notifications", async () => {
	let resolve: (value: DesktopMailFeed) => void = () => {};
	let shown = 0;
	const observer = createDesktopMailObserver({
		userId: "owner",
		permitted: () => true,
		read: () =>
			new Promise((done) => {
				resolve = done;
			}),
		show: () => {
			shown++;
			return { close() {} };
		},
	});
	const stop = observer.subscribe(() => {});
	const pending = observer.refresh();
	await Promise.resolve();
	stop();
	resolve(feed("late"));
	await pending;
	expect(shown).toBe(0);
	expect(observer.getSnapshot()).toBe("idle");
});

test("missing permission skips requests and mismatched actors are rejected", async () => {
	let permitted = false;
	let requests = 0;
	const observer = createDesktopMailObserver({
		userId: "owner",
		permitted: () => permitted,
		read: async () => {
			requests++;
			return { ...feed("private"), userId: "other" };
		},
		show: () => {
			throw new Error("Must not display another user's notification");
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		expect(requests).toBe(0);
		permitted = true;
		await observer.refresh();
		expect(observer.getSnapshot()).toBe("unavailable");
	} finally {
		stop();
	}
});
