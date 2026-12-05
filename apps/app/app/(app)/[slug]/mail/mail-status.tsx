"use client";
import { Badge } from "@crm/ui/components/badge";
import { MailSyncIndicator } from "@crm/ui/components/mail-state";
import { useQuery } from "@tanstack/react-query";
import { Clock3, Reply } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mailSyncHealth } from "@/lib/mail-sync-health";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";

export function MailStatus({
	onInspect,
}: {
	onInspect?: () => void;
	onFollowUp?: () => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const runtime = useQuery({
		...trpc.google.mailRuntime.queryOptions(),
		refetchInterval: 30000,
	});
	const accounts = useQuery({
		...trpc.mailAccounts.list.queryOptions(),
		refetchInterval: 30000,
	});
	const health = mailSyncHealth(accounts.data?.items ?? [], runtime.data);
	const failed =
		runtime.isError ||
		accounts.isError ||
		health.failed.length > 0 ||
		(!accounts.isPending && health.active.length === 0);
	return (
		<div role="status" className="px-2 py-2 text-muted-foreground text-xs">
			{failed ? (
				<button
					type="button"
					onClick={onInspect}
					title={
						health.failed[0]?.lastError ??
						txt("查看邮箱状态", "Inspect mailbox status")
					}
				>
					<MailSyncIndicator
						tone="error"
						label={txt("邮箱需要检查", "Mailbox needs attention")}
					/>
				</button>
			) : (
				<MailSyncIndicator
					title={
						health.lastSyncedAt
							? txt("上次同步：", "Last sync: ") +
								new Date(health.lastSyncedAt).toLocaleString()
							: undefined
					}
					tone={
						runtime.isPending || accounts.isPending
							? "pending"
							: runtime.data?.automaticSync
								? "healthy"
								: "manual"
					}
					label={
						runtime.isPending || accounts.isPending
							? txt("检查邮箱…", "Checking mailbox…")
							: runtime.data?.automaticSync
								? txt("自动同步中", "Automatic sync enabled")
								: txt("手动同步", "Manual sync")
					}
				/>
			)}
		</div>
	);
}

export function MailFollowUpLinks({
	onSelect,
}: {
	onSelect: (focus: "reply" | "due") => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const summary = useQuery({
		...trpc.mailWork.summary.queryOptions(),
		refetchInterval: 30000,
	});
	return (
		<div className="flex flex-col gap-0.5 border-t pt-2">
			{[
				{
					focus: "reply" as const,
					label:
						language !== "en"
							? localizeUiText(language, "待回复")
							: "Needs reply",
					icon: Reply,
					count: summary.data?.needsReply,
				},
				{
					focus: "due" as const,
					label:
						language !== "en"
							? localizeUiText(language, "跟进到期")
							: "Follow-up due",
					icon: Clock3,
					count: summary.data?.due,
				},
			].map((item) => (
				<button
					type="button"
					key={item.focus}
					data-mail-work-focus={item.focus}
					data-attention={Boolean(item.count)}
					onClick={() => onSelect(item.focus)}
					className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
				>
					<item.icon className="size-3.5" />
					<span className="flex-1">{item.label}</span>
					<span className="tabular-nums">{item.count ?? "—"}</span>
				</button>
			))}
		</div>
	);
}

export function DeliveryBadge({
	outcome,
}: {
	outcome: string | null | undefined;
}) {
	const { language } = useLanguage();
	if (!outcome || outcome === "ACCEPTED") return null;
	const labels: Record<string, [string, string]> = {
		SUBMITTING: ["提交中", "Submitting"],
		REJECTED: ["未被接受", "Rejected"],
		PARTIAL: ["部分接受", "Partially accepted"],
		UNKNOWN: ["结果待核对", "Check result"],
		RELEASED: ["已解锁", "Released"],
	};
	const label = labels[outcome];
	return label ? (
		<Badge
			variant={
				outcome === "REJECTED" || outcome === "UNKNOWN" || outcome === "PARTIAL"
					? "destructive"
					: "outline"
			}
		>
			{label[language !== "en" ? 0 : 1]}
		</Badge>
	) : null;
}
