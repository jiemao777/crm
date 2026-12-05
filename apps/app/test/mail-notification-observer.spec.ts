import { describe, expect, it } from "bun:test";
import {
	createMailNotificationObserver,
	type MailNotificationFeed,
	type MailNotificationItem,
	type MailNotificationWindow,
} from "../app/(app)/[slug]/mail/mail-notification-observer";

const at = "2026-10-08T08:00:00.000Z";
const item = (id: string): MailNotificationItem => ({
	id,
	threadId: `thread-${id}`,
	fromEmail: "buyer@example.test",
	fromName: "Buyer",
	subject: "Private quote",
});
const feed = (
	items: MailNotificationItem[] = [],
	version: number | null = null,
): MailNotificationFeed => ({
	startedAt: at,
	checkedAt: at,
	nextAfter: at,
	nextAfterId: null,
	hasMore: false,
	preferenceVersion: version,
	items,
});

function harness(
	read?: (input: MailNotificationWindow) => Promise<MailNotificationFeed>,
) {
	let response = feed();
	let failure = false;
	const inputs: MailNotificationWindow[] = [];
	const shown: MailNotificationItem[][] = [];
	const dismissed: (string | number)[] = [];
	const observer = createMailNotificationObserver({
		read: async (input) => {
			inputs.push(input);
			if (failure) throw new Error("Read access revoked.");
			return read ? read(input) : response;
		},
		show: (items) => {
			shown.push(items);
			return `notification-${shown.length}`;
		},
		dismiss: (id) => dismissed.push(id),
	});
	return {
		observer,
		inputs,
		shown,
		dismissed,
		respond: (value: MailNotificationFeed) => {
			response = value;
		},
		fail: (value: boolean) => {
			failure = value;
		},
	};
}

describe("new mail notification lifecycle", () => {
	it("continues a capped page using the exact copy cursor", async () => {
		const h = harness();
		const stop = h.observer.subscribe(() => {});
		try {
			await h.observer.refresh();
			h.respond({
				...feed([item("first")]),
				hasMore: true,
				nextAfterId: "copy-050",
			});
			await h.observer.refresh();
			h.respond(feed([item("second")]));
			await h.observer.refresh();
			expect(h.inputs.at(-1)).toEqual({
				startedAt: at,
				after: at,
				afterId: "copy-050",
			});
			expect(h.shown.flat().map((row) => row.id)).toEqual(["first", "second"]);
		} finally {
			stop();
		}
	});
	it("establishes a baseline, groups arrivals and deduplicates overlap or multiple own copies", async () => {
		const h = harness();
		h.respond(feed([item("old")]));
		const stop = h.observer.subscribe(() => {});
		try {
			await h.observer.refresh();
			expect(h.shown).toEqual([]);
			h.respond(feed([item("old"), item("new"), item("new")]));
			await h.observer.refresh();
			expect(h.shown).toHaveLength(1);
			expect(h.shown[0]?.map((row) => row.id)).toEqual(["new"]);
			await h.observer.refresh();
			expect(h.shown).toHaveLength(1);
			expect(h.inputs[0]).toEqual({});
			expect(h.inputs[1]).toEqual({ startedAt: at, after: at });
		} finally {
			stop();
		}
		expect(h.dismissed).toEqual(["notification-1"]);
	});

	it("dismisses content on errors and restarts without replaying messages from the gap", async () => {
		const h = harness();
		const stop = h.observer.subscribe(() => {});
		try {
			await h.observer.refresh();
			h.respond(feed([item("arrival")]));
			await h.observer.refresh();
			h.fail(true);
			await h.observer.refresh();
			expect(h.observer.getSnapshot()).toBe("unavailable");
			expect(h.dismissed).toEqual(["notification-1"]);
			h.fail(false);
			h.respond(feed([item("gap")]));
			await h.observer.refresh();
			expect(h.inputs.at(-1)).toEqual({});
			expect(h.shown).toHaveLength(1);
			h.respond(feed([item("gap"), item("after-recovery")]));
			await h.observer.refresh();
			expect(h.shown.at(-1)?.map((row) => row.id)).toEqual(["after-recovery"]);
		} finally {
			stop();
		}
	});

	it("does not replay disabled-period mail after preferences change", async () => {
		const h = harness();
		const stop = h.observer.subscribe(() => {});
		try {
			await h.observer.refresh();
			h.respond(feed([], 1));
			await h.observer.refresh();
			h.respond(feed([item("disabled-period")], 2));
			await h.observer.refresh();
			expect(h.shown).toEqual([]);
			h.respond(feed([item("disabled-period"), item("enabled-arrival")], 2));
			await h.observer.refresh();
			expect(h.shown[0]?.map((row) => row.id)).toEqual(["enabled-arrival"]);
		} finally {
			stop();
		}
	});

	it("ignores in-flight content when the mail UI has closed", async () => {
		let resolve: ((value: MailNotificationFeed) => void) | undefined;
		const h = harness(
			() =>
				new Promise((done) => {
					resolve = done;
				}),
		);
		const stop = h.observer.subscribe(() => {});
		const request = h.observer.refresh();
		await Promise.resolve();
		stop();
		resolve?.(feed([item("late")]));
		await request;
		expect(h.shown).toEqual([]);
		expect(h.observer.getSnapshot()).toBe("idle");
		await h.observer.refresh();
		expect(h.inputs).toHaveLength(1);
	});

	it("stops and clears reminders in a hidden tab and establishes a new visible baseline", async () => {
		let visible = true;
		let visibility: (() => void) | undefined;
		let removed = false;
		let response = feed();
		const shown: MailNotificationItem[][] = [];
		const dismissed: (string | number)[] = [];
		const observer = createMailNotificationObserver({
			read: async () => response,
			show: (rows) => {
				shown.push(rows);
				return "visible-toast";
			},
			dismiss: (id) => dismissed.push(id),
			visible: () => visible,
			listenVisibility: (listener) => {
				visibility = listener;
				return () => {
					removed = true;
				};
			},
		});
		const stop = observer.subscribe(() => {});
		try {
			await observer.refresh();
			response = feed([item("visible-arrival")]);
			await observer.refresh();
			visible = false;
			visibility?.();
			await observer.refresh();
			expect(dismissed).toEqual(["visible-toast"]);
			response = feed([item("hidden-arrival")]);
			visible = true;
			visibility?.();
			await observer.refresh();
			expect(shown).toHaveLength(1);
		} finally {
			stop();
		}
		expect(removed).toBe(true);
	});
});
