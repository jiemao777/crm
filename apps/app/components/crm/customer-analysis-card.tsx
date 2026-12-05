"use client";

import type { AnalysisEvidence } from "@crm/db/customer-analysis";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { RecordInsight } from "@crm/ui/components/record-insight";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { customerRecordReadPermission } from "@/lib/customer-record-read-permission";
import { useLanguage } from "@/lib/i18n";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

function evidencePath(
	source: Pick<AnalysisEvidence, "kind" | "id" | "threadId">,
	companyId: string,
) {
	const id = encodeURIComponent(source.id);
	switch (source.kind) {
		case "mail":
			return `/mail?folder=all&message=${id}&thread=${encodeURIComponent(source.threadId ?? "")}`;
		case "deal":
			return `/deals?record=deal:${id}`;
		case "quote":
			return `/quotations?id=${id}`;
		case "followup":
			return `/companies/${encodeURIComponent(companyId)}?tab=activity`;
		default:
			return `/orders/${id}`;
	}
}

export function CustomerAnalysisCard({
	companyId,
	openAssistant,
}: {
	companyId: string;
	openAssistant: () => void;
}) {
	const { language, locale } = useLanguage();
	const trpc = useTRPC();
	const client = useTRPCClient();
	const access = useAccess();
	const url = useWorkspaceUrl();
	const t = (zh: string, traditional: string, en: string) =>
		language === "en" ? en : language === "zh-Hant" ? traditional : zh;
	const input = { id: companyId, language };
	const readable = access.can("company", "read");
	const query = useQuery({
		queryKey: [
			"customer-analysis",
			input,
			customerRecordReadPermission(access.permission),
		],
		queryFn: ({ signal }) =>
			client.companies.customerAnalysis.query(input, { signal }),
		enabled: readable,
		staleTime: 0,
		gcTime: 0,
		refetchInterval: 60000,
		retry: false,
	});
	const ai = useQuery(trpc.settings.aiStatus.queryOptions());
	const generate = useMutation(
		trpc.companies.generateCustomerAnalysis.mutationOptions({
			onSuccess: async () => {
				await query.refetch();
			},
		}),
	);
	const data =
		readable && query.isFetchedAfterMount && !query.isError ? query.data : null;
	const title = t("AI 客户分析", "AI 客戶分析", "AI customer analysis");
	const headings = {
		summary: t("核心摘要", "核心摘要", "Summary"),
		interactions: t("近期互动", "近期互動", "Recent interactions"),
		value: t("客户价值与趋势", "客戶價值與趨勢", "Value and trends"),
		nextSteps: t("跟进建议", "跟進建議", "Suggested follow-up"),
	};
	const format = (date: string) =>
		new Intl.DateTimeFormat(locale, {
			dateStyle: "medium",
			timeZone: "UTC",
		}).format(new Date(date));
	const labels = {
		mail: t("邮件", "郵件", "Email"),
		followup: t("跟进", "跟進", "Activity"),
		deal: t("商机", "商機", "Deal"),
		order: t("订单", "訂單", "Order"),
		payment: t("收款", "收款", "Payment"),
		quote: t("报价", "報價", "Quotation"),
	};
	const controls = (
		<Button
			type="button"
			size="sm"
			variant="outline"
			disabled={
				!readable ||
				ai.data?.enabled !== true ||
				generate.isPending ||
				query.isPending
			}
			onClick={() => generate.mutate(input)}
		>
			{generate.isPending
				? t("生成中…", "產生中…", "Generating…")
				: data
					? t("重新生成", "重新產生", "Regenerate")
					: t("生成分析", "產生分析", "Generate analysis")}
		</Button>
	);
	const error = query.error || generate.error;
	const message = error?.message.includes("NO_ANALYSIS_EVIDENCE")
		? t(
				"暂无可分析的往来或交易记录。",
				"暫無可分析的往來或交易記錄。",
				"No accessible correspondence or transactions to analyze.",
			)
		: error?.message.includes("ANALYSIS_SOURCES_CHANGED")
			? t(
					"资料已变化，请重新生成。",
					"資料已變更，請重新產生。",
					"The sources changed. Generate again.",
				)
			: t(
					"分析暂不可用，请重试。",
					"分析暫不可用，請重試。",
					"Analysis is unavailable. Please retry.",
				);
	return (
		<RecordInsight
			title={title}
			expandLabel={title}
			pending={query.isPending || generate.isPending}
			summary={
				data?.report.summary.map((item) => item.text).join("\n") ??
				(ai.data?.enabled === false
					? t(
							"工作区 AI 已关闭。",
							"工作區 AI 已關閉。",
							"Workspace AI is off.",
						)
					: query.isPending
						? t("正在读取报告…", "正在讀取報告…", "Loading report…")
						: t(
								"根据可见的客户往来和交易记录生成报告。",
								"根據可見的客戶往來和交易記錄產生報告。",
								"Generate a report from accessible correspondence and transactions.",
							))
			}
			action={controls}
			meta={
				<div className="grid gap-2">
					{error && <span role="alert">{message}</span>}
					{data && (
						<>
							<span>
								{t("更新于", "更新於", "Updated")} {format(data.updatedAt)}
							</span>
							<Dialog>
								<DialogTrigger asChild>
									<Button size="sm" variant="outline">
										{t("查看完整分析", "查看完整分析", "View full analysis")}
									</Button>
								</DialogTrigger>
								<DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
									<DialogHeader>
										<DialogTitle>{title}</DialogTitle>
										<DialogDescription>
											{format(data.from)} – {format(data.updatedAt)} (UTC) ·{" "}
											{t("往来邮件", "往來郵件", "Emails")} {data.mailCount} ·{" "}
											{t("沟通天数", "溝通天數", "Active days")}{" "}
											{data.activeDays} ·{" "}
											{t(
												"纳入正文分析的邮件",
												"納入正文分析的郵件",
												"Email excerpts analyzed",
											)}{" "}
											{data.sources.filter((s) => s.kind === "mail").length}
										</DialogDescription>
									</DialogHeader>
									{(Object.keys(headings) as (keyof typeof headings)[]).map(
										(section) => (
											<section key={section} className="grid gap-2">
												<h3 className="font-semibold">{headings[section]}</h3>
												{section === "value" &&
													data.sources.some((s) => s.transaction) && (
														<details>
															<summary>
																{t(
																	"查看交易原始记录",
																	"查看交易原始記錄",
																	"View transaction records",
																)}
															</summary>
															<ul className="grid gap-1 py-2">
																{data.sources.map(
																	(s) =>
																		s.transaction && (
																			<li key={s.source}>
																				<Link
																					className="text-primary underline"
																					href={url(evidencePath(s, companyId))}
																				>
																					{labels[s.kind]} · {s.label}
																				</Link>{" "}
																				· {s.transaction}
																			</li>
																		),
																)}
															</ul>
														</details>
													)}
												{!data.report[section].length && (
													<p>
														{t(
															"现有资料不足。",
															"現有資料不足。",
															"Insufficient evidence.",
														)}
													</p>
												)}
												{data.report[section].map((f) => (
													<div key={f.text} className="grid gap-1">
														<p>{f.text}</p>
														<div className="flex flex-wrap gap-2">
															{[...new Set(f.sources)].map((index) => {
																const source = data.sources[index - 1];
																if (!source) return null;
																if (source.followupText)
																	return (
																		<details key={index} className="text-xs">
																			<summary>
																				{labels.followup} ·{" "}
																				{source.label || format(source.date)}
																			</summary>
																			<p className="whitespace-pre-wrap">
																				{source.followupText}
																			</p>
																			<Link
																				href={url(
																					evidencePath(source, companyId),
																				)}
																				className="text-primary underline"
																			>
																				{t(
																					"查看客户动态",
																					"查看客戶動態",
																					"View customer activity",
																				)}
																			</Link>
																		</details>
																	);
																return (
																	<Link
																		key={index}
																		href={url(evidencePath(source, companyId))}
																		className="text-xs text-primary underline"
																	>
																		{labels[source.kind]} ·{" "}
																		{source.label || format(source.date)}
																	</Link>
																);
															})}
														</div>
													</div>
												))}
											</section>
										),
									)}
								</DialogContent>
							</Dialog>
						</>
					)}
					<Button
						type="button"
						variant="link"
						size="sm"
						onClick={openAssistant}
					>
						{t("打开 AI 助手", "開啟 AI 助手", "Open AI assistant")}
					</Button>
				</div>
			}
		/>
	);
}
