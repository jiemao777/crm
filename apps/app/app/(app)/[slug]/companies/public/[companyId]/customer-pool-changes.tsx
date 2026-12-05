"use client";

import { canReadAllCustomerPool } from "@crm/db/access-policy";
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
import {
	customerHistoryFieldLabel,
	customerHistoryFieldValue,
} from "@/lib/customer-history-display";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerPoolChanges({ companyId }: { companyId: string }) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [page, setPage] = useState(1);
	const permission = access.permission;
	const read = canReadAllCustomerPool(permission);
	const options = trpc.customerPool.changes.queryOptions({
		companyId,
		page,
		pageSize: 20,
	});
	const query = useQuery({
		queryKey: [...options.queryKey, JSON.stringify(permission)],
		queryFn: (context) => {
			if (typeof options.queryFn !== "function")
				throw new Error("Customer changes query is unavailable");
			return options.queryFn({ ...context, queryKey: options.queryKey });
		},
		enabled: read,
		staleTime: 0,
	});
	if (access.pending || !read) return null;
	const data = !query.error ? query.data : undefined;
	const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh ? localizeUiText(language, "客户编辑记录") : "Customer changes"}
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
									? localizeUiText(language, "重试编辑记录")
									: "Retry customer changes"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{query.isPending ? (
					<p>
						{zh
							? localizeUiText(language, "正在读取客户编辑记录")
							: "Loading customer changes"}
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
											? localizeUiText(language, "编辑公司信息")
											: "Edited company"}{" "}
										·{" "}
										{row.changes
											.map((change) =>
												customerHistoryFieldLabel(change.field, language),
											)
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
													<TableCell>
														{customerHistoryFieldLabel(change.field, language)}
													</TableCell>
													<TableCell>
														{customerHistoryFieldValue(
															change.field,
															change.before,
															language,
															change.beforeProductPaths,
														)}
													</TableCell>
													<TableCell>
														{customerHistoryFieldValue(
															change.field,
															change.after,
															language,
															change.afterProductPaths,
														)}
													</TableCell>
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
									? localizeUiText(language, "暂无已记录的客户编辑")
									: "No recorded customer changes"}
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
								? localizeUiText(language, "上一页编辑记录")
								: "Previous changes"}
						</Button>
						<Button
							variant="outline"
							disabled={page >= pages || query.isFetching}
							onClick={() => setPage((value) => value + 1)}
						>
							{zh ? localizeUiText(language, "下一页编辑记录") : "Next changes"}
						</Button>
					</>
				) : null}
			</CardContent>
		</Card>
	);
}
