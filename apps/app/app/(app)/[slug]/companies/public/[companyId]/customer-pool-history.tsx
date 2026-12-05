"use client";

import { canReadAllCustomerPool } from "@crm/db/access-policy";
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
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerPoolHistory({ companyId }: { companyId: string }) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [view, setView] = useState<{
		page: number;
		kind: "all" | "RELEASE" | "CLAIM" | "AUTO_RELEASE";
	}>({ page: 1, kind: "all" });
	const permission = access.permission;
	const read = canReadAllCustomerPool(permission);
	const options = trpc.customerPool.history.queryOptions({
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
		RELEASE: zh ? localizeUiText(language, "手动移入公海") : "Manual release",
		CLAIM: zh ? localizeUiText(language, "领取到私海") : "Claim",
		AUTO_RELEASE: zh
			? localizeUiText(language, "自动移入公海")
			: "Automatic release",
	};
	const data = !query.error ? query.data : undefined;
	const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh
						? localizeUiText(language, "公海流转记录")
						: "Public-pool transitions"}
					{data ? ` (${data.total})` : ""}
				</CardTitle>
			</CardHeader>
			<CardContent>
				<p>
					{zh
						? localizeUiText(
								language,
								"此处展示系统已记录的公海移入与领取事件。",
							)
						: "Shows public-pool releases and claims recorded by this system."}
				</p>
				<Select
					value={view.kind}
					disabled={query.isFetching}
					onValueChange={(kind) => {
						if (
							kind === "all" ||
							kind === "RELEASE" ||
							kind === "CLAIM" ||
							kind === "AUTO_RELEASE"
						)
							setView({ page: 1, kind });
					}}
				>
					<SelectTrigger
						aria-label={
							zh ? localizeUiText(language, "公海流转类型") : "Transition type"
						}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							{zh
								? localizeUiText(language, "全部流转类型")
								: "All transitions"}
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
									? localizeUiText(language, "重试流转记录")
									: "Retry transitions"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{query.isPending ? (
					<p>
						{zh
							? localizeUiText(language, "正在读取流转记录")
							: "Loading transitions"}
					</p>
				) : null}
				{data ? (
					<>
						<SimpleTable
							columns={[
								{ header: zh ? localizeUiText(language, "操作") : "Action" },
								{ header: zh ? localizeUiText(language, "操作人") : "Actor" },
								{
									header: zh
										? localizeUiText(language, "原跟进人")
										: "Previous owner",
								},
								{
									header: zh
										? localizeUiText(language, "新跟进人")
										: "New owner",
								},
								{ header: zh ? localizeUiText(language, "原因") : "Reason" },
								{ header: zh ? localizeUiText(language, "时间") : "Time" },
							]}
						>
							{data.rows.map((row) => (
								<SimpleTableRow key={row.id}>
									<TableCell>{names[row.kind]}</TableCell>
									<TableCell>{row.actorName || "—"}</TableCell>
									<TableCell>{row.previousOwnerName || "—"}</TableCell>
									<TableCell>{row.nextOwnerName || "—"}</TableCell>
									<TableCell>{row.reason || "—"}</TableCell>
									<TableCell>
										{new Date(row.createdAt).toLocaleString(
											localeFor(language),
										)}
									</TableCell>
								</SimpleTableRow>
							))}
						</SimpleTable>
						{data.rows.length === 0 ? (
							<p>
								{zh
									? localizeUiText(language, "暂无已记录的公海流转")
									: "No recorded public-pool transitions"}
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
								? localizeUiText(language, "上一页流转记录")
								: "Previous transitions"}
						</Button>
						<Button
							variant="outline"
							disabled={view.page >= pages || query.isFetching}
							onClick={() =>
								setView((value) => ({ ...value, page: value.page + 1 }))
							}
						>
							{zh
								? localizeUiText(language, "下一页流转记录")
								: "Next transitions"}
						</Button>
					</>
				) : null}
			</CardContent>
		</Card>
	);
}
