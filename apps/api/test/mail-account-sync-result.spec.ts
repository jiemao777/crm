import { describe, expect, it, mock } from "bun:test";
import type { Db } from "@crm/db";
import {
	type ProviderMailboxSyncOutcome,
	presentMailboxSyncResult,
} from "../src/mail-accounts/mail-account-sync-result";
import { MailAccountsService } from "../src/mail-accounts/mail-accounts.service";

function harness(
	outcome: ProviderMailboxSyncOutcome,
	options: {
		provider?: "IMAP" | "GMAIL";
		legacy?: boolean;
		running?: boolean;
		rejected?: boolean;
	} = {},
) {
	const account = {
		id: "fixture-account",
		userId: "fixture-owner",
		enabled: true,
		provider: options.provider ?? "IMAP",
		legacyZohoMailboxId: options.legacy ? "fixture-legacy" : null,
	};
	const row = { ...account, folders: [] };
	const syncRow = {
		id: "fixture-google-sync",
		userId: account.userId,
		mailboxAccountId: account.id,
		status: options.running ? "RUNNING" : "IDLE",
	};
	const provider = mock(async () => {
		if (options.rejected)
			throw new Error(
				"Authentication failed with password=synthetic-private-password",
			);
		return { ...outcome, userId: account.userId };
	});
	const syncAccount = mock(provider);
	const legacySync = mock(provider);
	const gmailSync = mock(provider);
	const database = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		mailboxAccount: {
			findFirst: async ({
				where,
			}: {
				where: { userId: string; id: string };
			}) =>
				where.userId === account.userId && where.id === account.id
					? account
					: null,
			findUniqueOrThrow: async () => row,
		},
		zohoMailbox: {
			findUniqueOrThrow: async () => ({ id: "fixture-legacy", folders: [] }),
		},
		mailboxSync: { findFirst: async () => syncRow },
	} as unknown as Db;
	const service = new MailAccountsService(
		database,
		{} as never,
		{ sync: legacySync, syncAccount } as never,
		{} as never,
		{} as never,
		{} as never,
		{ sync: gmailSync } as never,
	);
	const list = { configured: true, items: [] };
	service.list = mock(async () => list);
	return { service, account, list, syncAccount, legacySync, gmailSync };
}

describe("manual mailbox sync outcome", () => {
	it("preserves the account list and reports the actual independent IMAP result", async () => {
		const h = harness({ status: "synced", messagesWritten: 0 });
		const result = await h.service.syncNow(h.account.userId, h.account.id);
		expect(result.configured).toBe(h.list.configured);
		expect(result.items).toBe(h.list.items);
		expect(result.sync).toEqual({
			accountId: h.account.id,
			status: "synced",
			messagesWritten: 0,
			threadsTouched: null,
			reason: null,
			pendingContinuation: false,
		});
		expect(h.syncAccount).toHaveBeenCalledTimes(1);
		expect(h.legacySync).not.toHaveBeenCalled();
		expect(h.gmailSync).not.toHaveBeenCalled();
	});

	it("reports skipped, reconnect and failed results instead of converting them to success", async () => {
		for (const status of ["skipped", "reconnect", "failed"] as const) {
			const h = harness({
				status,
				reason: "Authentication failed: synthetic-private-password",
			});
			const result = await h.service.syncNow(h.account.userId, h.account.id);
			expect(result.sync.status).toBe(status);
			expect(result.sync.reason).not.toContain("synthetic-private-password");
			expect(result.sync.reason).toContain("authorization failed");
			expect(result.sync.messagesWritten).toBeNull();
		}
	});

	it("returns waiting when the legacy IMAP provider already has a running sync", async () => {
		const h = harness(
			{ status: "skipped", reason: "A Zoho Mail sync is already running." },
			{ legacy: true },
		);
		const result = await h.service.syncNow(h.account.userId, h.account.id);
		expect(result.sync.status).toBe("running");
		expect(result.sync.reason).toContain("already running");
		expect(result.sync.reason).not.toContain("did not complete");
		expect(h.legacySync).toHaveBeenCalledTimes(1);
		expect(h.syncAccount).not.toHaveBeenCalled();
	});

	it("reports successful Gmail counts and preserves its rate limited outcome", async () => {
		const done = harness(
			{ status: "synced", messagesWritten: 3, threadsTouched: 2 },
			{ provider: "GMAIL" },
		);
		const result = await done.service.syncNow(
			done.account.userId,
			done.account.id,
		);
		expect(result.sync).toEqual({
			accountId: done.account.id,
			status: "synced",
			messagesWritten: 3,
			threadsTouched: 2,
			reason: null,
			pendingContinuation: false,
		});
		expect(done.gmailSync).toHaveBeenCalledTimes(1);
		expect(done.syncAccount).not.toHaveBeenCalled();
		const limited = harness(
			{ status: "rate-limited", reason: "429 private-account@example.test" },
			{ provider: "GMAIL" },
		);
		const pending = await limited.service.syncNow(
			limited.account.userId,
			limited.account.id,
		);
		expect(pending.sync.status).toBe("rate-limited");
		expect(pending.sync.reason).toContain("rate limit");
		expect(pending.sync.reason).not.toContain("private-account");
	});

	it("continues Gmail pagination when the persisted sync is running", async () => {
		const h = harness(
			{ status: "synced" },
			{ provider: "GMAIL", running: true },
		);
		const result = await h.service.syncNow(h.account.userId, h.account.id);
		expect(result.sync.status).toBe("synced");
		expect(h.gmailSync).toHaveBeenCalledTimes(1);
		expect(h.syncAccount).not.toHaveBeenCalled();
	});

	it("sanitizes rejected provider calls and reports a failed result", async () => {
		const h = harness({ status: "synced" }, { rejected: true });
		const result = await h.service.syncNow(h.account.userId, h.account.id);
		expect(result.sync.status).toBe("failed");
		expect(result.sync.reason).not.toContain("synthetic-private-password");
		expect(result.sync.reason).toContain("authorization failed");
	});

	it("keeps ownership checks and Gmail backfill rejection ahead of provider calls", async () => {
		const h = harness({ status: "synced" }, { provider: "GMAIL" });
		await expect(
			h.service.syncNow("another-member", h.account.id),
		).rejects.toThrow("not found");
		await expect(
			h.service.syncNow(h.account.userId, h.account.id, true),
		).rejects.toThrow("backfill is unavailable");
		expect(h.gmailSync).not.toHaveBeenCalled();
	});

	it("does not label another advanced cursor as an active running sync", () => {
		const result = presentMailboxSyncResult("account", {
			status: "skipped",
			reason: "Another sync advanced this cursor.",
		});
		expect(result.status).toBe("skipped");
		expect(result.reason).toContain("already updated");
		expect(result.reason).not.toContain("did not complete");
	});

	it("keeps continuation separate from the actual outcome", () => {
		const partial = presentMailboxSyncResult(
			"account",
			{ status: "synced", messagesWritten: 2 },
			true,
		);
		expect(partial.status).toBe("synced");
		expect(partial.pendingContinuation).toBe(true);
		expect(partial.messagesWritten).toBe(2);
		expect(
			presentMailboxSyncResult("account", { status: "failed" }, true)
				.pendingContinuation,
		).toBe(false);
	});
});
