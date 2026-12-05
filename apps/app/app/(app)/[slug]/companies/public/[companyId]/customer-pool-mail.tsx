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
import { CustomerMailTrail } from "@/components/crm/customer-mail-trail";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerPoolMail({ companyId }: { companyId: string }) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [view, setView] = useState<{
		page: number;
		direction: "all" | "INBOUND" | "OUTBOUND";
	}>({ page: 1, direction: "all" });
	const permission = access.permission;
	const read =
		canReadAllCustomerPool(permission) &&
		(!permission?.enabled ||
			grantScopes(permission.grants, "mail", "read").length > 0);
	const options = trpc.customerPool.mail.queryOptions({
		companyId,
		...view,
		pageSize: 20,
	});
	const query = useQuery({
		queryKey: [...options.queryKey, JSON.stringify(permission)],
		queryFn: (context) => {
			if (typeof options.queryFn !== "function")
				throw new Error("Customer mail query is unavailable");
			return options.queryFn({ ...context, queryKey: options.queryKey });
		},
		enabled: read,
		staleTime: 0,
	});
	if (access.pending || !read) return null;
	const data = !query.error ? query.data : undefined;
	if (data && !data.enabled)
		return <CustomerMailTrail companyId={companyId} publicPool />;
	const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh ? localizeUiText(language, "邮件动态") : "Mail activity"}
					{data ? ` (${data.total})` : ""}
				</CardTitle>
			</CardHeader>
			<CardContent>
				<CustomerMailTrail
					companyId={companyId}
					publicPool
					showEntries={false}
				/>
				<Select
					value={view.direction}
					disabled={query.isFetching}
					onValueChange={(direction) => {
						if (
							direction === "all" ||
							direction === "INBOUND" ||
							direction === "OUTBOUND"
						)
							setView({ page: 1, direction });
					}}
				>
					<SelectTrigger
						aria-label={
							zh ? localizeUiText(language, "邮件动态方向") : "Mail direction"
						}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							{zh ? localizeUiText(language, "全部收发邮件") : "All mail"}
						</SelectItem>
						<SelectItem value="INBOUND">
							{zh ? localizeUiText(language, "收到的邮件") : "Received mail"}
						</SelectItem>
						<SelectItem value="OUTBOUND">
							{zh ? localizeUiText(language, "发出的邮件") : "Sent mail"}
						</SelectItem>
					</SelectContent>
				</Select>
				{query.error ? (
					<Alert variant="destructive">
						<AlertDescription>
							{query.error.message}
							<Button variant="outline" onClick={() => void query.refetch()}>
								{zh
									? localizeUiText(language, "重试邮件动态")
									: "Retry mail activity"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{query.isPending ? (
					<p>
						{zh
							? localizeUiText(language, "正在读取邮件动态")
							: "Loading mail activity"}
					</p>
				) : null}
				{data ? (
					<>
						{data.rows.map((row) => (
							<Card key={row.id}>
								<CardHeader>
									<CardTitle>
										{row.subject ||
											(zh ? localizeUiText(language, "无主题") : "No subject")}
									</CardTitle>
								</CardHeader>
								<CardContent>
									<p>
										{row.direction === "INBOUND"
											? zh
												? localizeUiText(language, "收到")
												: "Received"
											: zh
												? localizeUiText(language, "发出")
												: "Sent"}{" "}
										· {row.fromName || row.fromEmail}
									</p>
									<p>{row.snippet || "—"}</p>
									<p>
										{new Date(row.sentAt).toLocaleString(localeFor(language))}
									</p>
								</CardContent>
							</Card>
						))}
						{data.rows.length === 0 ? (
							<p>
								{zh
									? localizeUiText(language, "暂无可读取的邮件动态")
									: "No readable mail activity"}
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
								? localizeUiText(language, "上一页邮件动态")
								: "Previous mail activity"}
						</Button>
						<Button
							variant="outline"
							disabled={view.page >= pages || query.isFetching}
							onClick={() =>
								setView((value) => ({ ...value, page: value.page + 1 }))
							}
						>
							{zh
								? localizeUiText(language, "下一页邮件动态")
								: "Next mail activity"}
						</Button>
					</>
				) : null}
			</CardContent>
		</Card>
	);
}
