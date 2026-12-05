import type { RouterOutputs } from "./trpc/types";

type Mailbox = RouterOutputs["mailAccounts"]["list"]["items"][number];
type SyncMailbox = Pick<
	Mailbox,
	| "id"
	| "enabled"
	| "owned"
	| "canRead"
	| "status"
	| "lastError"
	| "lastSyncedAt"
>;
type SyncRuntime = Pick<
	RouterOutputs["google"]["mailRuntime"],
	"automaticSync" | "intervalSeconds"
>;

export function mailSyncHealth(
	items: readonly SyncMailbox[],
	runtime: SyncRuntime | undefined,
	now = Date.now(),
) {
	const active = items.filter(
		(item) => item.enabled && (item.owned || item.canRead),
	);
	const failed = active.filter(
		(item) =>
			item.status === "NEEDS_RECONNECT" ||
			item.status === "FAILED" ||
			Boolean(item.lastError) ||
			(runtime?.automaticSync &&
				item.status !== "RUNNING" &&
				item.lastSyncedAt !== null &&
				now - new Date(item.lastSyncedAt).getTime() >
					runtime.intervalSeconds * 2500),
	);
	const lastSyncedAt = active
		.flatMap((item) => (item.lastSyncedAt ? [item.lastSyncedAt] : []))
		.sort()
		.at(-1);
	return { active, failed, lastSyncedAt };
}
