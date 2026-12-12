"use client";

import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useQueryState } from "nuqs";
import { PageShellDescription, PageShellTitle } from "@/components/page-shell";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { overviewParsers } from "./overview-search-params";
import { useWorkbenchSummary } from "./use-workbench-summary";
import { WorkbenchStatus } from "./workbench-status-bar";

function LarkGreeting({ name }: { name: string }) {
	const { language } = useLanguage();
	const { data, dataUpdatedAt, isError } = useWorkbenchSummary(
		"lark",
		"greeting",
	).summaryQuery;
	const time =
		data && dataUpdatedAt
			? new Intl.DateTimeFormat(language === "en" ? "en-GB" : "zh-CN", {
					hour: "2-digit",
					minute: "2-digit",
					hourCycle: "h23",
					timeZone: data.workday.timeZone,
				}).format(dataUpdatedAt)
			: null;
	const hour = time ? Number(time.slice(0, 2)) : null;
	const greeting =
		language === "en"
			? hour === null
				? "Welcome"
				: hour < 12
					? "Good morning"
					: hour < 18
						? "Good afternoon"
						: "Good evening"
			: hour === null
				? "你好"
				: hour < 12
					? "上午好"
					: hour < 18
						? "下午好"
						: "晚上好";
	return (
		<>
			<PageShellTitle>
				{greeting}
				{language === "en" ? ", " : "，"}
				{name}
			</PageShellTitle>
			<div
				data-slot="lark-workbench-intro"
				className="col-span-full row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted-foreground"
			>
				{data ? (
					<span>
						{language === "en" ? `Updated at ${time}` : `更新于 ${time}`}
					</span>
				) : null}
				{isError && !data ? (
					<span>
						{language === "en" ? "Summary unavailable" : "工作台摘要暂时不可用"}
					</span>
				) : null}
				<WorkbenchStatus />
			</div>
		</>
	);
}

export function OverviewGreeting() {
	const trpc = useTRPC();
	const { t } = useLanguage();
	const { data: me } = useSuspenseQuery(trpc.users.me.queryOptions());
	const [scope] = useQueryState("scope", overviewParsers.scope);
	const { uiStyle } = useUiStyle();
	if (uiStyle === "lark")
		return <LarkGreeting name={me.name.split(" ")[0] || me.name} />;

	return (
		<>
			<PageShellTitle className="text-2xl font-semibold">
				{t("dashboard.welcome", { name: me.name.split(" ")[0] ?? me.name })}
			</PageShellTitle>
			<PageShellDescription>
				{scope === "me" ? t("dashboard.subtitle") : t("dashboard.teamSubtitle")}
			</PageShellDescription>
			<WorkbenchStatus />
		</>
	);
}
