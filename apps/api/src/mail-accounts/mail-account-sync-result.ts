import { safeSyncReason } from "../mail/sync-safety";

export type ProviderMailboxSyncOutcome = {
	status: "synced" | "skipped" | "reconnect" | "rate-limited" | "failed";
	messagesWritten?: number;
	threadsTouched?: number;
	reason?: string;
};

export type MailboxSyncResult = {
	accountId: string;
	status: ProviderMailboxSyncOutcome["status"] | "running";
	messagesWritten: number | null;
	threadsTouched: number | null;
	reason: string | null;
	pendingContinuation: boolean;
};

export async function runMailboxSync(
	operation: () => Promise<ProviderMailboxSyncOutcome>,
): Promise<ProviderMailboxSyncOutcome> {
	try {
		return await operation();
	} catch (error) {
		return { status: "failed", reason: safeSyncReason(error) };
	}
}

export function presentMailboxSyncResult(
	accountId: string,
	outcome: ProviderMailboxSyncOutcome,
	pendingContinuation = false,
): MailboxSyncResult {
	const running =
		outcome.status === "skipped" &&
		/already running/i.test(outcome.reason ?? "");
	const skippedReason =
		outcome.status === "skipped" ? (outcome.reason ?? "") : "";
	const reason = running
		? "A mailbox sync is already running. Wait for it to finish and refresh its status."
		: /encryption.*not configured/i.test(skippedReason)
			? "Mailbox credential encryption is not configured. Ask the administrator to configure mailbox connections."
			: /account.*disabled/i.test(skippedReason)
				? "This mailbox account is disabled. Enable it before syncing."
				: /not connected|disconnected/i.test(skippedReason)
					? "This mailbox account is not connected. Reconnect it before syncing."
					: /advanced this cursor/i.test(skippedReason)
						? "Another sync already updated this mailbox. Refresh its status before retrying."
						: outcome.reason
							? safeSyncReason(outcome.reason)
							: null;
	return {
		accountId,
		status: running ? "running" : outcome.status,
		messagesWritten: outcome.messagesWritten ?? null,
		threadsTouched: outcome.threadsTouched ?? null,
		reason,
		pendingContinuation: outcome.status === "synced" && pendingContinuation,
	};
}
