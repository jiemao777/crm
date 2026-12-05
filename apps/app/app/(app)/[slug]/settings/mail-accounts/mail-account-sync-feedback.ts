import type { RouterOutputs } from "@/lib/trpc/types";

type SyncResult = RouterOutputs["mailAccounts"]["syncNow"]["sync"];
type Text = (zh: string, en: string) => string;

export function mailboxSyncFeedback(sync: SyncResult | undefined, txt: Text) {
	if (!sync)
		return {
			kind: "info" as const,
			message: txt(
				"同步请求已处理，尚未获得完成结果，请刷新查看状态",
				"The sync request was processed without a completion result. Refresh to check its status.",
			),
			description: undefined,
		};
	if (sync.status === "synced" && sync.pendingContinuation)
		return {
			kind: "info" as const,
			message: txt(
				"本轮邮箱同步已完成，后续邮件仍待同步",
				"This mailbox sync round completed. More messages are still waiting to sync.",
			),
			description: undefined,
		};
	if (sync.status === "synced")
		return {
			kind: "success" as const,
			message:
				sync.messagesWritten === null
					? txt("本次邮箱同步已完成", "This mailbox sync completed")
					: sync.messagesWritten === 0
						? txt(
								"本次邮箱同步已完成，没有新增邮件",
								"This mailbox sync completed without new messages",
							)
						: txt(
								`本次邮箱同步已完成，新增 ${sync.messagesWritten} 封邮件`,
								`This mailbox sync completed with ${sync.messagesWritten} new messages`,
							),
			description: undefined,
		};
	if (sync.status === "running")
		return {
			kind: "info" as const,
			message: txt(
				"邮箱同步正在进行，请稍后刷新",
				"Mailbox sync is already running. Refresh shortly.",
			),
			description: undefined,
		};
	return {
		kind:
			sync.status === "failed" || sync.status === "reconnect"
				? ("error" as const)
				: ("warning" as const),
		message:
			sync.status === "reconnect"
				? txt(
						"邮箱需要重新连接，请更新授权",
						"Reconnect this mailbox to update its authorization",
					)
				: sync.status === "rate-limited"
					? txt(
							"邮箱服务限制了同步频率，请稍后重试",
							"The mail provider limited sync requests. Retry later.",
						)
					: sync.status === "failed"
						? txt("本次邮箱同步失败", "This mailbox sync failed")
						: txt("本次未执行邮箱同步", "This mailbox sync was skipped"),
		description: sync.reason ?? undefined,
	};
}
