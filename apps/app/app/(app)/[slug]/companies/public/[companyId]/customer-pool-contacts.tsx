"use client";

import { canReadAllCustomerPool, grantScopes } from "@crm/db/access-policy";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { CustomerSummary } from "@crm/ui/components/customer-workspace";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CustomerComposeButton } from "@/components/crm/customer-compose-button";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerPoolContacts({
	companyId,
	compact = false,
}: {
	companyId: string;
	compact?: boolean;
}) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [page, setPage] = useState(1);
	const permission = access.permission;
	const read =
		canReadAllCustomerPool(permission) &&
		(!permission?.enabled ||
			grantScopes(permission.grants, "contact", "read").includes("all"));
	const options = trpc.customerPool.contacts.queryOptions({
		companyId,
		page,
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
	if (query.error)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{query.error.message}
					<Button variant="outline" onClick={() => void query.refetch()}>
						{zh ? localizeUiText(language, "重试联系人") : "Retry contacts"}
					</Button>
				</AlertDescription>
			</Alert>
		);
	if (!query.data)
		return (
			<p>
				{zh ? localizeUiText(language, "正在读取联系人") : "Loading contacts"}
			</p>
		);
	if (!query.data.visible) return null;
	const data = query.data;
	const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh ? localizeUiText(language, "联系人") : "Contacts"} ({data.total})
				</CardTitle>
			</CardHeader>
			<CardContent>
				{compact ? (
					data.rows.map((contact) => (
						<CustomerSummary
							key={contact.id}
							title={
								contactDisplayName(contact) ||
								(zh ? localizeUiText(language, "联系人") : "Contact")
							}
							fields={[
								{
									label: zh ? localizeUiText(language, "邮箱") : "Email",
									value: contact.email || "—",
								},
								{
									label: zh ? localizeUiText(language, "电话") : "Phone",
									value: contact.phone || "—",
								},
								{
									label: zh ? localizeUiText(language, "职位") : "Title",
									value: contact.title || "—",
								},
								{
									label: zh
										? localizeUiText(language, "写邮件")
										: "Write email",
									value: (
										<CustomerComposeButton
											recipients={[
												{
													email: contact.email,
													name: contactDisplayName(contact) || null,
												},
											]}
										/>
									),
								},
								...(contact.primary
									? [
											{
												label: zh
													? localizeUiText(language, "主要联系人")
													: "Primary contact",
												value: zh ? localizeUiText(language, "是") : "Yes",
											},
										]
									: []),
							]}
						/>
					))
				) : (
					<SimpleTable
						columns={[
							{ header: zh ? localizeUiText(language, "姓名") : "Name" },
							{ header: zh ? localizeUiText(language, "邮箱") : "Email" },
							{ header: zh ? localizeUiText(language, "电话") : "Phone" },
							{ header: zh ? localizeUiText(language, "职位") : "Title" },
							{
								header: zh
									? localizeUiText(language, "主要联系人")
									: "Primary contact",
							},
							{
								header: zh ? localizeUiText(language, "写邮件") : "Write email",
							},
						]}
					>
						{data.rows.map((contact) => (
							<SimpleTableRow key={contact.id}>
								<TableCell>{contactDisplayName(contact) || "—"}</TableCell>
								<TableCell>{contact.email || "—"}</TableCell>
								<TableCell>{contact.phone || "—"}</TableCell>
								<TableCell>{contact.title || "—"}</TableCell>
								<TableCell>
									{contact.primary
										? zh
											? localizeUiText(language, "是")
											: "Yes"
										: "—"}
								</TableCell>
								<TableCell>
									<CustomerComposeButton
										recipients={[
											{
												email: contact.email,
												name: contactDisplayName(contact) || null,
											},
										]}
									/>
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				)}
				{data.rows.length === 0 ? (
					<p>{zh ? localizeUiText(language, "暂无联系人") : "No contacts"}</p>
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
					{zh ? localizeUiText(language, "上一页联系人") : "Previous contacts"}
				</Button>
				<Button
					variant="outline"
					disabled={page >= pages || query.isFetching}
					onClick={() => setPage((value) => value + 1)}
				>
					{zh ? localizeUiText(language, "下一页联系人") : "Next contacts"}
				</Button>
			</CardContent>
		</Card>
	);
}
