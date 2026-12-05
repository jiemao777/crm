import { describe, expect, it } from "bun:test";
import { mailSyncHealth } from "../lib/mail-sync-health";

const now = Date.parse("2026-11-12T12:00:00Z");
const runtime = {
	automaticSync: true,
	intervalSeconds: 60,
	sendingEnabled: false,
};
const account = {
	id: "bound-mailbox",
	enabled: true,
	owned: true,
	canRead: true,
	canSend: false,
	status: "IDLE" as const,
	lastError: null,
	lastSyncedAt: new Date(now - 30_000).toISOString(),
};

describe("mail sync health", () => {
	it("accepts a healthy mailbox when sending is disabled", () => {
		const result = mailSyncHealth([account], runtime, now);
		expect(result.active).toHaveLength(1);
		expect(result.failed).toHaveLength(0);
		expect(result.lastSyncedAt).toBe(account.lastSyncedAt);
	});

	it("reports reconnect and failure even without an error message", () => {
		for (const status of ["NEEDS_RECONNECT", "FAILED"] as const)
			expect(
				mailSyncHealth([{ ...account, status }], runtime, now).failed,
			).toHaveLength(1);
	});

	it("keeps a provider error visible beside a healthy mailbox", () => {
		const broken = { ...account, id: "broken", lastError: "Connection failed" };
		expect(mailSyncHealth([account, broken], runtime, now).failed).toEqual([
			broken,
		]);
	});

	it("detects stale automatic sync but permits manual sync and an active pass", () => {
		const stale = {
			...account,
			lastSyncedAt: new Date(now - 180_000).toISOString(),
		};
		expect(mailSyncHealth([stale], runtime, now).failed).toHaveLength(1);
		expect(
			mailSyncHealth([stale], { ...runtime, automaticSync: false }, now).failed,
		).toHaveLength(0);
		expect(
			mailSyncHealth([{ ...stale, status: "RUNNING" }], runtime, now).failed,
		).toHaveLength(0);
	});

	it("excludes paused and unreadable shared mailboxes from receive health", () => {
		const paused = {
			...account,
			enabled: false,
			status: "NEEDS_RECONNECT" as const,
		};
		const sendOnly = {
			...account,
			owned: false,
			canRead: false,
			status: "FAILED" as const,
		};
		expect(
			mailSyncHealth([paused, sendOnly], runtime, now).active,
		).toHaveLength(0);
		expect(
			mailSyncHealth([account, paused, sendOnly], runtime, now).failed,
		).toHaveLength(0);
	});

	it("includes readable shared mailboxes and uses the latest successful sync", () => {
		const shared = {
			...account,
			id: "shared",
			owned: false,
			lastSyncedAt: new Date(now).toISOString(),
		};
		const result = mailSyncHealth([account, shared], runtime, now);
		expect(result.active).toHaveLength(2);
		expect(result.lastSyncedAt).toBe(shared.lastSyncedAt);
	});

	it("does not invent a failure or a successful sync during initial setup", () => {
		const result = mailSyncHealth(
			[{ ...account, status: "RUNNING", lastSyncedAt: null }],
			undefined,
			now,
		);
		expect(result.failed).toHaveLength(0);
		expect(result.lastSyncedAt).toBeUndefined();
		expect(mailSyncHealth([], runtime, now).active).toHaveLength(0);
	});
});
