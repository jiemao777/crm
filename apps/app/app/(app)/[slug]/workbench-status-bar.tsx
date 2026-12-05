"use client";

import { Button } from "@crm/ui/components/button";
import { MailSyncIndicator } from "@crm/ui/components/mail-state";
import {
	WorkbenchStatusBar,
	WorkbenchStatusChip,
} from "@crm/ui/components/workbench-metric";
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { SHANGHAI_TIME_ZONE, shanghaiDate } from "@/lib/business-date";
import { useLanguage } from "@/lib/i18n";
import { mailSyncHealth } from "@/lib/mail-sync-health";
import { useTRPC } from "@/lib/trpc/client";
import { useSyncExchangeRates } from "@/lib/use-sync-exchange-rates";

const subscribeMinute = (notify: () => void) => {
	const timer = window.setInterval(notify, 60000);
	return () => window.clearInterval(timer);
};
const currentMinute = () => Math.floor(Date.now() / 60000);
const serverMinute = () => null;

const weekday = new Intl.DateTimeFormat("zh-CN", {
	weekday: "short",
	timeZone: SHANGHAI_TIME_ZONE,
});

function todayLabel(at: Date) {
	return `${shanghaiDate(at)} ${weekday.format(at)}`;
}

function minutesAgo(iso: string, minute: number) {
	const diff = Math.max(
		minute - Math.floor(new Date(iso).getTime() / 60000),
		0,
	);
	if (diff < 1) return "刚刚";
	if (diff < 60) return `${diff} 分钟前`;
	return `${Math.floor(diff / 60)} 小时前`;
}

export function WorkbenchStatus() {
	const trpc = useTRPC();
	const { t } = useLanguage();
	const minute = useSyncExternalStore(
		subscribeMinute,
		currentMinute,
		serverMinute,
	);
	const runtime = useQuery({
		...trpc.google.mailRuntime.queryOptions(),
		refetchInterval: 60000,
	});
	const accounts = useQuery({
		...trpc.mailAccounts.list.queryOptions(),
		refetchInterval: 60000,
	});
	const rate = useQuery({
		...trpc.exchangeRates.orderDefault.queryOptions({ currency: "USD" }),
		staleTime: 10 * 60000,
	});
	const rates = useQuery({
		...trpc.exchangeRates.list.queryOptions({ page: 1 }),
		staleTime: 5 * 60000,
		refetchInterval: 5 * 60000,
		retry: false,
	});
	const syncToday = useSyncExchangeRates();
	if (minute === null) return null;
	const today = new Date(minute * 60000);
	const health = mailSyncHealth(accounts.data?.items ?? [], runtime.data);
	const hasMailbox = !accounts.isPending && health.active.length > 0;
	const failed =
		runtime.isError || accounts.isError || health.failed.length > 0;
	const usd = rate.data?.rate ?? null;
	const needsRateConfirmation =
		rates.data?.canManage &&
		rates.data.sync.date === shanghaiDate(today) &&
		rates.data.sync.confirmedCurrencies === 0;
	return (
		<WorkbenchStatusBar aria-label="工作台状态">
			<span className="font-mono tabular-nums">{todayLabel(today)}</span>
			<span className="font-mono tabular-nums">上海时间 UTC+8</span>
			{accounts.isPending ? null : failed ? (
				<MailSyncIndicator tone="error" label="邮箱需要检查" />
			) : hasMailbox ? (
				<MailSyncIndicator
					tone={runtime.data?.automaticSync ? "healthy" : "manual"}
					label={
						health.lastSyncedAt
							? `邮箱同步正常 · ${minutesAgo(health.lastSyncedAt, minute)}`
							: runtime.data?.automaticSync
								? "邮箱自动同步中"
								: "邮箱手动同步"
					}
				/>
			) : null}
			{usd !== null ? (
				<WorkbenchStatusChip className="border-info/50 bg-info/20 text-foreground">
					汇率
					<span className="font-mono font-semibold tabular-nums">
						USD 100 = ¥{usd.toFixed(2)}
					</span>
					{rate.data?.effectiveDate ? (
						<span className="font-mono tabular-nums">
							· {rate.data.effectiveDate.slice(5)} 生效
						</span>
					) : null}
				</WorkbenchStatusChip>
			) : null}
			{needsRateConfirmation && (
				<Button
					variant="outline"
					size="xs"
					disabled={syncToday.isPending}
					onClick={() => syncToday.mutate()}
				>
					{t(
						syncToday.isPending
							? "exchangeRates.fetching"
							: "exchangeRates.confirmToday",
					)}
				</Button>
			)}
		</WorkbenchStatusBar>
	);
}
