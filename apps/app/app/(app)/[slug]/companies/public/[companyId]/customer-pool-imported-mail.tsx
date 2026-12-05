"use client";

import { canReadAllCustomerPool, grantScopes } from "@crm/db/access-policy";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerPoolImportedMail({ companyId }: { companyId: string }) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const [page, setPage] = useState(1);
	const permission = access.permission;
	const read =
		canReadAllCustomerPool(permission) &&
		(!permission?.enabled ||
			grantScopes(permission.grants, "mail", "read").includes("all"));
	const options = trpc.customerPool.importedMailHistory.queryOptions({
		companyId,
		page,
		pageSize: 20,
	});
	const query = useQuery({
		queryKey: [...options.queryKey, JSON.stringify(permission)],
		queryFn: (context) => {
			if (typeof options.queryFn !== "function")
				throw new Error("Historical activity query is unavailable");
			return options.queryFn({ ...context, queryKey: options.queryKey });
		},
		enabled: read && !access.pending,
		staleTime: 0,
	});
	if (access.pending || !read) return null;
	const data = query.error ? undefined : query.data;
	if (data?.total === 0) return null;
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{text("历史邮件动态", "Historical mail activity")}
					{data ? ` (${data.total})` : ""}
				</CardTitle>
			</CardHeader>
			<CardContent className="space-y-4">
				<p className="text-muted-foreground">
					{text(
						"从原系统导入的只读记录，保留原作者和时间。",
						"Read-only records imported with their original authors and dates.",
					)}
				</p>
				{query.error ? (
					<div role="alert">
						{query.error.message}
						<Button onClick={() => void query.refetch()}>
							{text("重试", "Retry")}
						</Button>
					</div>
				) : null}
				{query.isPending ? (
					<p>{text("正在读取历史动态", "Loading historical activity")}</p>
				) : null}
				{data?.rows.map((row) => (
					<article key={row.id} className="space-y-2 border-b pb-4">
						<h3 className="font-medium">
							{row.subject || text("无主题", "No subject")}
						</h3>
						<p className="whitespace-pre-wrap break-words">{row.body || "—"}</p>
						<p className="text-muted-foreground">
							{row.createdBy.name} ·{" "}
							{new Date(row.occurredAt ?? row.createdAt).toLocaleString(
								localeFor(language),
							)}
						</p>
					</article>
				))}
				{data ? (
					<div className="flex items-center gap-3">
						<Button
							variant="outline"
							disabled={page <= 1 || query.isFetching}
							onClick={() => setPage(page - 1)}
						>
							{text("上一页历史动态", "Previous history page")}
						</Button>
						<span>
							{page} / {Math.max(1, Math.ceil(data.total / data.pageSize))}
						</span>
						<Button
							variant="outline"
							disabled={page * data.pageSize >= data.total || query.isFetching}
							onClick={() => setPage(page + 1)}
						>
							{text("下一页历史动态", "Next history page")}
						</Button>
					</div>
				) : null}
			</CardContent>
		</Card>
	);
}
