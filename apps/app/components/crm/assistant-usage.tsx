"use client";

import { CRM_AI_TASKS } from "@crm/db/crm-assistant";
import { Button } from "@crm/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { assistantTasks, assistantText } from "@/lib/assistant-tasks";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";

export function AssistantUsage({ onBack }: { onBack: () => void }) {
	const { language, locale } = useLanguage();
	const text = (zh: string, en: string, hant: string) =>
		assistantText(language, zh, en, hant);
	const trpc = useTRPC();
	const usage = useQuery({
		...trpc.crmAssistant.usage.queryOptions(),
		refetchOnMount: "always",
	});
	const number = new Intl.NumberFormat(locale);
	const date = new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
	});
	const labels = new Map<string, string>(
		assistantTasks(language).map(({ id, label }) => [id, label]),
	);
	labels.set("chat", text("助手会话", "Assistant chat", "助手會話"));
	const groups = usage.data?.groups ?? [];
	const count = groups.reduce((sum, row) => sum + row.calls, 0);
	const success = groups.reduce(
		(sum, row) => sum + (row.succeeded ? row.calls : 0),
		0,
	);
	const failure = count - success;
	function tokenTotal(key: "inputTokens" | "outputTokens") {
		const reported = groups.reduce((sum, row) => sum + row[key].reported, 0);
		const total = groups.reduce((sum, row) => sum + (row[key].total ?? 0), 0);
		return reported
			? `${number.format(total)} / ${number.format(reported)}`
			: text("未回传", "Not reported", "未回傳");
	}

	return (
		<section className="assistant-panel">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<Button variant="ghost" onClick={onBack}>
					{text("返回会话", "Back to conversation", "返回會話")}
				</Button>
				<Button
					variant="ghost"
					disabled={usage.isFetching}
					onClick={() => void usage.refetch()}
				>
					{text("刷新统计", "Refresh usage", "重新整理統計")}
				</Button>
			</div>
			<h2>{text("AI 使用效果", "AI usage", "AI 使用效果")}</h2>
			<p>
				{text(
					"这里统计你近 30 天的实际模型调用。统计从启用调用记录时开始。",
					"Your recorded model calls over the last 30 days, starting when usage tracking was enabled.",
					"這裡統計你近 30 天的實際模型呼叫。統計從啟用呼叫記錄時開始。",
				)}
			</p>
			{usage.isPending ? (
				<p role="status">
					{text(
						"正在读取调用记录…",
						"Loading model calls…",
						"正在讀取呼叫記錄…",
					)}
				</p>
			) : null}
			{usage.isError ? (
				<p role="alert">
					{text(
						"调用记录加载失败，请刷新统计。",
						"Could not load model calls. Refresh to try again.",
						"呼叫記錄載入失敗，請重新整理統計。",
					)}
				</p>
			) : null}
			{usage.data ? (
				<>
					<dl aria-label={text("调用汇总", "Call totals", "呼叫總計")}>
						<div>
							<dt>{text("模型调用", "Model calls", "模型呼叫")}</dt>
							<dd>{number.format(count)}</dd>
						</div>
						<div>
							<dt>{text("成功", "Succeeded", "成功")}</dt>
							<dd>{number.format(success)}</dd>
						</div>
						<div>
							<dt>{text("失败", "Failed", "失敗")}</dt>
							<dd>{number.format(failure)}</dd>
						</div>
						<div>
							<dt>
								{text(
									"输入 Token / 回传次数",
									"Input tokens / reported calls",
									"輸入 Token / 回傳次數",
								)}
							</dt>
							<dd>{tokenTotal("inputTokens")}</dd>
						</div>
						<div>
							<dt>
								{text(
									"输出 Token / 回传次数",
									"Output tokens / reported calls",
									"輸出 Token / 回傳次數",
								)}
							</dt>
							<dd>{tokenTotal("outputTokens")}</dd>
						</div>
					</dl>
					{count ? (
						<>
							<h3 className="text-sm font-semibold">
								{text("按任务统计", "Calls by task", "依任務統計")}
							</h3>
							<ul className="divide-y text-sm">
								{CRM_AI_TASKS.map((task) => {
									const taskCount = groups
										.filter((row) => row.task === task)
										.reduce((sum, row) => sum + row.calls, 0);
									return (
										<li
											key={task}
											className="flex justify-between gap-2 py-1.5"
										>
											<span>{labels.get(task)}</span>
											<span>{number.format(taskCount)}</span>
										</li>
									);
								})}
							</ul>
							<h3 className="text-sm font-semibold">
								{text("最近调用", "Recent calls", "最近呼叫")}
							</h3>
							<ul
								className="divide-y text-sm"
								aria-label={text("最近调用", "Recent calls", "最近呼叫")}
							>
								{usage.data.recent.map((call) => (
									<li key={call.id} className="grid gap-1 py-2">
										<div className="flex flex-wrap justify-between gap-2">
											<span>{labels.get(call.task)}</span>
											<time dateTime={call.occurredAt}>
												{date.format(new Date(call.occurredAt))}
											</time>
										</div>
										<div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
											<span className="break-all">
												{call.modelId ??
													text(
														"模型未回传",
														"Model not reported",
														"模型未回傳",
													)}
											</span>
											<span>
												{call.succeeded
													? text("成功", "Succeeded", "成功")
													: text("失败", "Failed", "失敗")}
											</span>
										</div>
									</li>
								))}
							</ul>
						</>
					) : (
						<p>
							{text(
								"近 30 天暂无实际调用记录。",
								"No recorded calls in the last 30 days.",
								"近 30 天暫無實際呼叫記錄。",
							)}
						</p>
					)}
				</>
			) : null}
		</section>
	);
}
