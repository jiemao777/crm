"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export function CustomerMailTrail({
	companyId,
	showEntries = true,
	publicPool = false,
}: {
	companyId: string;
	showEntries?: boolean;
	publicPool?: boolean;
}) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const { language, locale } = useLanguage();
	const text = (chinese: string, english: string) =>
		localizeUiText(language, chinese, english);
	const [page, setPage] = useState(1);
	const status = useQuery({
		...trpc.customerMailTrail.status.queryOptions({ companyId }),
		refetchInterval: (query) =>
			query.state.data?.status === "QUEUED" ||
			query.state.data?.status === "RUNNING"
				? 1500
				: false,
	});
	const list = useQuery({
		...trpc.customerMailTrail.list.queryOptions({
			companyId,
			page,
			pageSize: 20,
		}),
		enabled: showEntries,
	});
	const rebuild = useMutation({
		...trpc.customerMailTrail.rebuild.mutationOptions(),
		onSuccess: async () => {
			setPage(1);
			await Promise.all([
				cache.invalidateQueries({
					queryKey: trpc.customerMailTrail.status.queryKey({ companyId }),
				}),
				cache.invalidateQueries({
					queryKey: trpc.customerMailTrail.list.queryKey(),
				}),
				cache.invalidateQueries({
					queryKey: trpc.activities.timeline.queryKey(),
				}),
				cache.invalidateQueries({
					queryKey: trpc.activities.timelineCounts.queryKey(),
				}),
				cache.invalidateQueries({
					queryKey: trpc.customerPool.mail.queryKey(),
				}),
			]);
		},
	});
	const error = status.error ?? list.error ?? rebuild.error;
	const busy =
		rebuild.isPending ||
		(status.data?.status === "RUNNING" && !status.data.retryable);
	return (
		<section
			className="flex flex-col gap-3"
			aria-label={text("重建客户邮件动态", "Rebuild customer mail activity")}
		>
			<div className="flex items-center justify-between">
				<h3 className="font-medium">
					{text("邮件动态重建", "Mail activity rebuild")}
				</h3>
				<Button
					variant="outline"
					disabled={busy}
					onClick={() => rebuild.mutate({ companyId })}
				>
					{busy
						? text("正在重建…", "Rebuilding…")
						: text("重建邮件动态", "Rebuild mail activity")}
				</Button>
			</div>
			<p className="text-sm text-muted-foreground">
				{publicPool
					? text(
							"只重建当前用户的公海邮件；",
							"Rebuilds only your own public-pool mail. ",
						)
					: text(
							"重建当前可见的客户邮件；",
							"Rebuilds the customer mail you can see. ",
						)}
				{text(
					"已关联商机的邮件不重复生成。",
					"Mail already linked to an inquiry is not duplicated.",
				)}
				{status.data?.status === "COMPLETE"
					? localizeUiText(
							language,
							{ parts: [" 共 ", " 封。"], values: [status.data.messageCount] },
							` ${status.data.messageCount} messages.`,
						)
					: ""}
			</p>
			{error && (
				<Alert variant="destructive">
					<AlertDescription>{error.message}</AlertDescription>
				</Alert>
			)}
			{status.data?.status === "FAILED" && (
				<p role="alert">{status.data.error}</p>
			)}
			{showEntries &&
				(list.isPending ? (
					<p>{text("正在读取…", "Loading…")}</p>
				) : list.data?.rows.length ? (
					<ul className="divide-y">
						{list.data.rows.map((row) => (
							<li key={row.id} className="py-2">
								<p>{row.subject ?? text("无主题", "No subject")}</p>
								<p className="text-sm text-muted-foreground">
									{new Date(row.sentAt).toLocaleString(locale)} ·{" "}
									{row.direction === "INBOUND"
										? text("收到", "Received")
										: text("发出", "Sent")}
								</p>
								<p className="text-sm">{row.snippet}</p>
							</li>
						))}
					</ul>
				) : (
					<p className="text-sm text-muted-foreground">
						{text("暂无重建邮件动态。", "No rebuilt mail activity yet.")}
					</p>
				))}
			{showEntries && (
				<div className="flex gap-2">
					<Button
						variant="outline"
						disabled={page === 1}
						onClick={() => setPage((value) => value - 1)}
					>
						{text("上一页", "Previous")}
					</Button>
					<Button
						variant="outline"
						disabled={!list.data || page * 20 >= list.data.total}
						onClick={() => setPage((value) => value + 1)}
					>
						{text("下一页", "Next")}
					</Button>
				</div>
			)}
		</section>
	);
}
