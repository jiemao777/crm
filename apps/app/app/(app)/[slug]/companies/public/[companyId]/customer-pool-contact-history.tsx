"use client";

import { canReadAllCustomerPool, grantScopes } from "@crm/db/access-policy";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@crm/ui/components/accordion";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerPoolContactHistory({
	companyId,
}: {
	companyId: string;
}) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [page, setPage] = useState(1);
	const permission = access.permission;
	const read = canReadAllCustomerPool(permission);
	const contacts =
		!!permission &&
		(!permission.enabled ||
			grantScopes(permission.grants, "contact", "read").includes("all"));
	const { queryKey, queryFn } = trpc.customerPool.contactHistory.queryOptions({
		companyId,
		page,
		pageSize: 20,
	});
	const query = useQuery({
		queryKey: [
			...queryKey,
			{
				userId: permission?.userId,
				enabled: permission?.enabled,
				policyVersion: permission?.policyVersion,
				memberVersion: permission?.memberVersion,
				systemRole: permission?.systemRole,
				grants: permission?.grants,
			},
		],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Contact history query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		enabled: read && contacts,
		staleTime: 0,
	});
	if (access.pending || !read || !contacts) return null;
	const labels = {
		nickname: zh ? localizeUiText(language, "昵称") : "Nickname",
		firstName: zh ? localizeUiText(language, "名字") : "First name",
		lastName: zh ? localizeUiText(language, "姓氏") : "Last name",
		email: zh ? localizeUiText(language, "邮箱") : "Email",
		phone: zh ? localizeUiText(language, "电话") : "Phone",
		title: zh ? localizeUiText(language, "职位") : "Title",
		facebookUrl: "Facebook",
		linkedinUrl: "LinkedIn",
		twitterUrl: "Twitter",
		githubUrl: "GitHub",
		gender: zh ? localizeUiText(language, "性别") : "Gender",
		notes: zh ? localizeUiText(language, "备注") : "Notes",
	};
	const value = (entry: string | string[] | null) =>
		Array.isArray(entry) ? entry.join("、") || "—" : entry || "—";
	const data = !query.error ? query.data : undefined;
	if (data && !data.visible) return null;
	const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh
						? localizeUiText(language, "联系人创建记录")
						: "Contact creation history"}
					{data ? ` (${data.total})` : ""}
				</CardTitle>
			</CardHeader>
			<CardContent>
				{query.error ? (
					<Alert variant="destructive">
						<AlertDescription>
							{query.error.message}
							<Button variant="outline" onClick={() => void query.refetch()}>
								{zh
									? localizeUiText(language, "重试联系人记录")
									: "Retry contact history"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{query.isPending ? (
					<p>
						{zh
							? localizeUiText(language, "正在读取联系人创建记录")
							: "Loading contact history"}
					</p>
				) : null}
				{data ? (
					<>
						<Accordion type="multiple">
							{data.rows.map((row) => (
								<AccordionItem key={row.id} value={row.id}>
									<AccordionTrigger>
										{new Date(row.createdAt).toLocaleString(
											localeFor(language),
										)}{" "}
										· {row.actorName || "—"} ·{" "}
										{zh
											? localizeUiText(language, "创建联系人")
											: "Created contact"}{" "}
										·{" "}
										{row.changes
											.map((change) => labels[change.field])
											.join("、")}
									</AccordionTrigger>
									<AccordionContent>
										<SimpleTable
											columns={[
												{
													header: zh
														? localizeUiText(language, "字段")
														: "Field",
												},
												{
													header: zh
														? localizeUiText(language, "修改前")
														: "Before",
												},
												{
													header: zh
														? localizeUiText(language, "修改后")
														: "After",
												},
											]}
										>
											{row.changes.map((change) => (
												<SimpleTableRow key={change.field}>
													<TableCell>{labels[change.field]}</TableCell>
													<TableCell>{value(change.before)}</TableCell>
													<TableCell>{value(change.after)}</TableCell>
												</SimpleTableRow>
											))}
										</SimpleTable>
									</AccordionContent>
								</AccordionItem>
							))}
						</Accordion>
						{data.rows.length === 0 ? (
							<p>
								{zh
									? localizeUiText(language, "暂无已记录的联系人创建")
									: "No recorded contact history"}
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
							disabled={page <= 1 || query.isFetching}
							onClick={() => setPage((value) => value - 1)}
						>
							{zh
								? localizeUiText(language, "上一页联系人记录")
								: "Previous contacts"}
						</Button>
						<Button
							variant="outline"
							disabled={page >= pages || query.isFetching}
							onClick={() => setPage((value) => value + 1)}
						>
							{zh
								? localizeUiText(language, "下一页联系人记录")
								: "Next contacts"}
						</Button>
					</>
				) : null}
			</CardContent>
		</Card>
	);
}
