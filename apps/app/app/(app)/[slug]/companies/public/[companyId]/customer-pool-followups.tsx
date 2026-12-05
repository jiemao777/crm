"use client";

import { canReadAllCustomerPool, grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerPoolFollowups({ companyId }: { companyId: string }) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [view, setView] = useState<{
		page: number;
		kind: "all" | "NOTE" | "CALL" | "MEETING";
	}>({ page: 1, kind: "all" });
	const permission = access.permission;
	const read =
		canReadAllCustomerPool(permission) &&
		(!permission?.enabled ||
			grantScopes(permission.grants, "followup", "read").includes("all"));
	const options = trpc.customerPool.followups.queryOptions({
		companyId,
		...view,
		pageSize: 20,
	});
	const query = useQuery({
		queryKey: [...options.queryKey, JSON.stringify(permission)],
		queryFn: (context) => {
			if (typeof options.queryFn !== "function")
				throw new Error("Customer query is unavailable");
			return options.queryFn({ ...context, queryKey: options.queryKey });
		},
		enabled: read,
		staleTime: 0,
	});
	if (access.pending || !read) return null;
	const names = {
		NOTE: zh ? localizeUiText(language, "跟进备注") : "Note",
		CALL: zh ? localizeUiText(language, "电话") : "Call",
		MEETING: zh ? localizeUiText(language, "会议") : "Meeting",
	};
	const data = !query.error ? query.data : undefined;
	const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh ? localizeUiText(language, "跟进记录") : "Follow-up records"}
					{data ? ` (${data.total})` : ""}
				</CardTitle>
			</CardHeader>
			<CardContent>
				<Select
					value={view.kind}
					disabled={query.isFetching}
					onValueChange={(kind) => {
						if (
							kind === "all" ||
							kind === "NOTE" ||
							kind === "CALL" ||
							kind === "MEETING"
						)
							setView({ page: 1, kind });
					}}
				>
					<SelectTrigger
						aria-label={
							zh ? localizeUiText(language, "跟进记录类型") : "Follow-up type"
						}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							{zh
								? localizeUiText(language, "全部跟进类型")
								: "All follow-up types"}
						</SelectItem>
						{Object.entries(names).map(([key, label]) => (
							<SelectItem key={key} value={key}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				{query.error ? (
					<Alert variant="destructive">
						<AlertDescription>
							{query.error.message}
							<Button variant="outline" onClick={() => void query.refetch()}>
								{zh
									? localizeUiText(language, "重试跟进记录")
									: "Retry follow-ups"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{query.isPending ? (
					<p>
						{zh
							? localizeUiText(language, "正在读取跟进记录")
							: "Loading follow-ups"}
					</p>
				) : null}
				{data ? (
					<>
						{data.rows.map((row) => (
							<Card key={row.id}>
								<CardHeader>
									<CardTitle>
										{row.subject ||
											(row.type === "NOTE" ||
											row.type === "CALL" ||
											row.type === "MEETING"
												? names[row.type]
												: row.type)}
									</CardTitle>
								</CardHeader>
								<CardContent>
									<p>{row.body || "—"}</p>
									<p>
										{row.createdBy.name} ·{" "}
										{new Date(row.createdAt).toLocaleString(
											localeFor(language),
										)}
									</p>
									{row.occurredAt ? (
										<p>
											{zh
												? localizeUiText(language, "发生时间")
												: "Occurred at"}
											：
											{new Date(row.occurredAt).toLocaleString(
												localeFor(language),
											)}
										</p>
									) : null}
								</CardContent>
							</Card>
						))}
						{data.rows.length === 0 ? (
							<p>
								{zh
									? localizeUiText(language, "暂无跟进记录")
									: "No follow-up records"}
							</p>
						) : null}
						<p>
							{zh
								? localizeUiText(language, {
										parts: ["第 ", " / ", " 页"],
										values: [data.page, pages],
									})
								: `Page ${data.page} of ${pages}`}
						</p>
						<Button
							variant="outline"
							disabled={view.page <= 1 || query.isFetching}
							onClick={() =>
								setView((value) => ({ ...value, page: value.page - 1 }))
							}
						>
							{zh
								? localizeUiText(language, "上一页跟进")
								: "Previous follow-ups"}
						</Button>
						<Button
							variant="outline"
							disabled={view.page >= pages || query.isFetching}
							onClick={() =>
								setView((value) => ({ ...value, page: value.page + 1 }))
							}
						>
							{zh ? localizeUiText(language, "下一页跟进") : "Next follow-ups"}
						</Button>
					</>
				) : null}
			</CardContent>
		</Card>
	);
}
