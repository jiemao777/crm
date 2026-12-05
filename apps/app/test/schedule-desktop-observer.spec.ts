import { expect, test } from "bun:test";
import { createScheduleDesktopCheckpoint } from "../lib/schedule-desktop-checkpoint";
import {
	createScheduleDesktopObserver,
	type ScheduleDesktopCheckpoint,
	type ScheduleDesktopFeed,
} from "../lib/schedule-desktop-observer";

function feed(items: string[] = [], version = 1): ScheduleDesktopFeed {
	return {
		userId: "test-user",
		preferenceVersion: version,
		page: {
			startedAt: "2030-01-01T00:00:00.000Z",
			nextAfter: "2030-01-01T00:00:05.000Z",
			nextAfterId: null,
			hasMore: false,
			items: items.map((id) => ({ id })),
		},
	};
}

test("desktop takeover rescans the saved baseline and rejects changed preferences", async () => {
	let saved: ScheduleDesktopCheckpoint | null = null;
	const checkpoint = {
		load: () => saved,
		save: (value: ScheduleDesktopCheckpoint | null) => {
			saved = value;
		},
	};
	let current = feed();
	const shown: number[] = [];
	const makeObserver = () =>
		createScheduleDesktopObserver({
			userId: "test-user",
			checkpoint,
			permitted: () => true,
			read: async (window) => {
				if (saved) expect(window.after).toBe(saved.startedAt);
				return current;
			},
			show: (count) => {
				shown.push(count);
				return { close: () => {} };
			},
		});
	const first = makeObserver();
	const stopFirst = first.subscribe(() => {});
	await first.refresh();
	stopFirst();
	expect(saved).not.toBeNull();
	current = feed(["pending"]);
	const second = makeObserver();
	const stopSecond = second.subscribe(() => {});
	await second.refresh();
	stopSecond();
	expect(shown).toEqual([1]);
	current = feed(["old"], 2);
	const third = makeObserver();
	const stopThird = third.subscribe(() => {});
	try {
		await third.refresh();
		expect(saved).toBeNull();
		expect(shown).toEqual([1]);
	} finally {
		stopThird();
	}
});

test("desktop checkpoint tolerates unavailable storage and rejects malformed records", () => {
	const entries = new Map<string, string>();
	const store = {
		getItem: (key: string) => entries.get(key) ?? null,
		setItem: (key: string, value: string) => {
			entries.set(key, value);
		},
		removeItem: (key: string) => {
			entries.delete(key);
		},
	};
	const checkpoint = createScheduleDesktopCheckpoint("user:a", () => store);
	const other = createScheduleDesktopCheckpoint("user:b", () => store);
	const value = {
		startedAt: "2030-01-01T00:00:00.000Z",
		preferenceVersion: 1,
	};
	checkpoint.save(value);
	expect(checkpoint.load()).toEqual(value);
	expect(other.load()).toBeNull();
	entries.set("user:a", '{"startedAt":"invalid","preferenceVersion":1}');
	expect(checkpoint.load()).toBeNull();
	entries.set("user:a", JSON.stringify({ ...value, preferenceVersion: -1 }));
	expect(checkpoint.load()).toBeNull();
	checkpoint.save(null);
	expect(entries.has("user:a")).toBe(false);
	const unavailable = createScheduleDesktopCheckpoint("user:a", () => {
		throw new Error("storage denied");
	});
	expect(unavailable.load()).toBeNull();
	expect(() => unavailable.save(value)).not.toThrow();
});

test("desktop reconstruction retries unconfirmed delivery against the fresh feed", async () => {
	let saved: ScheduleDesktopCheckpoint | null = null;
	let current = feed();
	let shown = 0;
	let acknowledgeFails = true;
	const checkpoint = {
		load: () => saved,
		save: (value: ScheduleDesktopCheckpoint | null) => {
			saved = value;
		},
	};
	const makeObserver = () =>
		createScheduleDesktopObserver({
			userId: "test-user",
			checkpoint,
			permitted: () => true,
			read: async () => current,
			show: () => {
				shown++;
				return { close: () => {} };
			},
			acknowledge: async (ids) => {
				expect(ids).toEqual(["pending"]);
				if (acknowledgeFails) throw new Error("connection lost");
				current = feed();
			},
		});
	const first = makeObserver();
	const stopFirst = first.subscribe(() => {});
	await first.refresh();
	current = feed(["pending"]);
	await first.refresh();
	expect(first.getSnapshot()).toBe("delivery-pending");
	stopFirst();
	acknowledgeFails = false;
	const second = makeObserver();
	const stopSecond = second.subscribe(() => {});
	try {
		await second.refresh();
		expect(shown).toBe(2);
		expect(second.getSnapshot()).toBe("watching");
		await second.refresh();
		expect(shown).toBe(2);
	} finally {
		stopSecond();
	}
});

test("desktop recovery clears checkpoints for disabled, foreign-account and denied permission states", async () => {
	for (const reason of ["disabled", "foreign", "denied"] as const) {
		let saved: ScheduleDesktopCheckpoint | null = {
			startedAt: feed().page?.startedAt ?? "",
			preferenceVersion: 1,
		};
		let shown = 0;
		let reads = 0;
		const observer = createScheduleDesktopObserver({
			userId: "test-user",
			checkpoint: {
				load: () => saved,
				save: (value) => {
					saved = value;
				},
			},
			permitted: () => reason !== "denied",
			read: async () => {
				reads++;
				if (reason === "disabled") return { ...feed(), page: null };
				return { ...feed(["private"]), userId: "another-account" };
			},
			show: () => {
				shown++;
				return { close: () => {} };
			},
		});
		const stop = observer.subscribe(() => {});
		try {
			await observer.refresh();
			expect(saved).toBeNull();
			expect(shown).toBe(0);
			expect(reads).toBe(reason === "denied" ? 0 : 1);
		} finally {
			stop();
		}
	}
});

test("desktop schedules establish a baseline, deduplicate and close when disabled", async () => {
	let current = feed();
	const counts: number[] = [];
	let closed = 0;
	const observer = createScheduleDesktopObserver({
		userId: "test-user",
		permitted: () => true,
		read: async () => current,
		show: (count) => {
			counts.push(count);
			return {
				close: () => {
					closed++;
				},
			};
		},
		interval: 60000,
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		expect(counts).toEqual([]);
		current = feed(["a", "b"]);
		await observer.refresh();
		expect(counts).toEqual([2]);
		await observer.refresh();
		expect(counts).toEqual([2]);
		current = { ...feed([], 2), page: null };
		await observer.refresh();
		expect(closed).toBe(1);
		await observer.refresh();
		expect(observer.getSnapshot()).toBe("disabled");
	} finally {
		stop();
	}
});

test("desktop schedules ignore responses arriving after unsubscription", async () => {
	let deliver: (value: ScheduleDesktopFeed) => void = () => {};
	let started = () => {};
	const entered = new Promise<void>((resolve) => {
		started = resolve;
	});
	const blocked = new Promise<ScheduleDesktopFeed>((resolve) => {
		deliver = resolve;
	});
	let shown = 0;
	const observer = createScheduleDesktopObserver({
		userId: "test-user",
		permitted: () => true,
		read: () => {
			started();
			return blocked;
		},
		show: () => {
			shown++;
			return { close: () => {} };
		},
	});
	const stop = observer.subscribe(() => {});
	const pending = observer.refresh();
	await entered;
	stop();
	deliver(feed(["a"]));
	await pending;
	expect(shown).toBe(0);
	expect(observer.getSnapshot()).toBe("idle");
});

test("desktop schedules suppress foreign-user responses and revoked browser permission", async () => {
	let permitted = true;
	let reads = 0;
	let shown = 0;
	const observer = createScheduleDesktopObserver({
		userId: "test-user",
		permitted: () => permitted,
		read: async () => {
			reads++;
			return { ...feed(["a"]), userId: "other-user" };
		},
		show: () => {
			shown++;
			return { close: () => {} };
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		expect(observer.getSnapshot()).toBe("unavailable");
		permitted = false;
		await observer.refresh();
		expect(reads).toBe(1);
		expect(shown).toBe(0);
		expect(observer.getSnapshot()).toBe("permission-required");
	} finally {
		stop();
	}
});

test("desktop acknowledgement retries without redisplaying and preserves unread delivery", async () => {
	let current = feed();
	let attempts = 0;
	let shown = 0;
	const observer = createScheduleDesktopObserver({
		userId: "test-user",
		permitted: () => true,
		read: async () => current,
		show: () => {
			shown++;
			return { close: () => {} };
		},
		acknowledge: async (ids) => {
			expect(ids).toEqual(["late"]);
			attempts++;
			if (attempts === 1) throw new Error("lost receipt");
			current = feed();
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		current = feed(["late"]);
		await observer.refresh();
		expect(observer.getSnapshot()).toBe("delivery-pending");
		expect(shown).toBe(1);
		await observer.refresh();
		expect(attempts).toBe(2);
		expect(shown).toBe(1);
		await observer.refresh();
		expect(shown).toBe(1);
	} finally {
		stop();
	}
});

test("desktop constructor failure retains the window for another delivery attempt", async () => {
	let current = feed();
	let attempts = 0;
	const observer = createScheduleDesktopObserver({
		userId: "test-user",
		permitted: () => true,
		read: async () => current,
		show: () => {
			attempts++;
			if (attempts === 1) throw new Error("display failed");
			return { close: () => {} };
		},
	});
	const stop = observer.subscribe(() => {});
	try {
		await observer.refresh();
		current = feed(["retry"]);
		await observer.refresh();
		expect(observer.getSnapshot()).toBe("unavailable");
		await observer.refresh();
		expect(attempts).toBe(2);
	} finally {
		stop();
	}
});
