import { describe, expect, it } from "bun:test";
import { mailboxSyncFeedback } from "../app/(app)/[slug]/settings/mail-accounts/mail-account-sync-feedback";
import type { RouterOutputs } from "../lib/trpc/types";

type SyncResult = RouterOutputs["mailAccounts"]["syncNow"]["sync"];
const zh = (text: string) => text;
const en = (_zh: string, text: string) => text;
const sync = (
	status: SyncResult["status"],
	messagesWritten: number | null = null,
): SyncResult => ({
	accountId: "fixture-account",
	status,
	messagesWritten,
	threadsTouched: null,
	reason: "Safe provider reason",
	pendingContinuation: false,
});

describe("mailbox manual sync feedback", () => {
	it("only reports completion for the synced outcome", () => {
		expect(mailboxSyncFeedback(sync("synced"), zh).kind).toBe("success");
		for (const status of [
			"skipped",
			"running",
			"reconnect",
			"rate-limited",
			"failed",
		] as const) {
			const feedback = mailboxSyncFeedback(sync(status), zh);
			expect(feedback.kind).not.toBe("success");
			expect(feedback.message).not.toContain("已完成");
		}
	});

	it("distinguishes a completed check without new mail from written messages", () => {
		expect(mailboxSyncFeedback(sync("synced", 0), zh).message).toContain(
			"没有新增邮件",
		);
		expect(mailboxSyncFeedback(sync("synced", 4), zh).message).toContain(
			"新增 4 封邮件",
		);
		expect(mailboxSyncFeedback(sync("synced"), zh).message).not.toContain(
			"新增",
		);
	});

	it("shows running as an informational waiting state without failure wording", () => {
		const feedback = mailboxSyncFeedback(sync("running"), zh);
		expect(feedback.kind).toBe("info");
		expect(feedback.message).toContain("正在进行");
		expect(feedback.description).toBeUndefined();
	});

	it("reports a completed Gmail round with more pending mail as information", () => {
		const feedback = mailboxSyncFeedback(
			{ ...sync("synced", 3), pendingContinuation: true },
			zh,
		);
		expect(feedback.kind).toBe("info");
		expect(feedback.message).toContain("后续邮件仍待同步");
	});

	it("shows reconnect and failure as errors with the safe provider reason", () => {
		for (const status of ["reconnect", "failed"] as const) {
			const feedback = mailboxSyncFeedback(sync(status), zh);
			expect(feedback.kind).toBe("error");
			expect(feedback.description).toBe("Safe provider reason");
		}
		expect(mailboxSyncFeedback(sync("reconnect"), zh).message).toContain(
			"重新连接",
		);
	});

	it("keeps skipped and provider limits distinct in both languages", () => {
		expect(mailboxSyncFeedback(sync("skipped"), zh).message).toContain(
			"未执行",
		);
		expect(mailboxSyncFeedback(sync("rate-limited"), zh).message).toContain(
			"频率",
		);
		expect(mailboxSyncFeedback(sync("skipped"), en).message).toContain(
			"skipped",
		);
		expect(mailboxSyncFeedback(sync("rate-limited"), en).message).toContain(
			"limited",
		);
	});

	it("does not assert completion for an older backend without a sync result", () => {
		const feedback = mailboxSyncFeedback(undefined, zh);
		expect(feedback.kind).toBe("info");
		expect(feedback.message).toContain("尚未获得完成结果");
		expect(feedback.message).not.toContain("已完成");
	});
});
