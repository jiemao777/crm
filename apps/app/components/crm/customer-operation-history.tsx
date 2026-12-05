"use client";

import { grantScopes } from "@crm/db/access-policy";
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
	customerHistoryKindLabel,
} from "@/lib/customer-history-display";
import { customerHistoryTime } from "@/lib/customer-history-time";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type Cursor = { createdAt: string; source: "CUSTOMER" | "POOL"; id: string };
type Permission = ReturnType<typeof useAccess>["permission"];

export function CustomerOperationHistory({
	companyId,
	publicPool = false,
}: {
	companyId: string;
	publicPool?: boolean;
}) {
	const access = useAccess();
	if (access.pending || !access.permission) return null;
	return (
		<Timeline
			key={JSON.stringify([companyId, publicPool, access.permission])}
			companyId={companyId}
			publicPool={publicPool}
			permission={access.permission}
		/>
	);
}

function Timeline({
	companyId,
	publicPool,
	permission,
}: {
	companyId: string;
	publicPool: boolean;
	permission: NonNullable<Permission>;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [cursors, setCursors] = useState<(Cursor | null)[]>([null]);
	const cursor = cursors.at(-1) ?? null;
	const read = permission.enabled
		? publicPool
			? grantScopes(permission.grants, "customer_pool", "read").includes("all")
			: grantScopes(permission.grants, "company", "read").length > 0
		: publicPool
			? permission.systemRole === "owner" || permission.systemRole === "admin"
			: true;
	const options = publicPool
		? trpc.customerPool.timeline.queryOptions({
				companyId,
				pageSize: 20,
				cursor,
			})
		: trpc.companies.operationHistory.queryOptions({
				companyId,
				pageSize: 20,
				cursor,
			});
	const { queryKey, queryFn } = options;
	const query = useQuery({
		queryKey: [
			...queryKey,
			{
				userId: permission.userId,
				enabled: permission.enabled,
				policyVersion: permission.policyVersion,
				memberVersion: permission.memberVersion,
				systemRole: permission.systemRole,
				grants: permission.grants,
			},
		],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Customer timeline query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		enabled: read,
		staleTime: 0,
	});
	if (!read) return null;
	const data = !query.error ? query.data : undefined;
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh ? localizeUiText(language, "操作历史") : "Operation history"}
				</CardTitle>
			</CardHeader>
			<CardContent>
				{query.error ? (
					<Alert variant="destructive">
						<AlertDescription>
							{query.error.message}
							<Button variant="outline" onClick={() => void query.refetch()}>
								{zh
									? localizeUiText(language, "重试操作历史")
									: "Retry history"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{query.isPending ? (
					<p>
						{zh
							? localizeUiText(language, "正在读取操作历史")
							: "Loading history"}
					</p>
				) : null}
				{data ? (
					<>
						<Accordion type="multiple">
							{data.rows.map((row) => (
								<AccordionItem
									key={`${row.source}:${row.id}`}
									value={`${row.source}:${row.id}`}
								>
									<AccordionTrigger>
										<span data-slot="history-entry-summary">
											<time dateTime={new Date(row.createdAt).toISOString()}>
												{customerHistoryTime(row.createdAt)}
											</time>
											<span>
												{row.actorName || "—"} ·{" "}
												{customerHistoryKindLabel(row.kind, language)}
											</span>
										</span>
									</AccordionTrigger>
									<AccordionContent>
										{row.source === "CUSTOMER" ? (
											<div data-slot="customer-history-comparison">
												{(["before", "after"] as const).map((side) => (
													<section key={side}>
														<h4>
															{localizeUiText(
																language,
																side === "before" ? "修改前" : "修改后",
																side === "before" ? "Before" : "After",
															)}
														</h4>
														<dl>
															{row.changes.map((change) => (
																<div key={change.field}>
																	<dt>
																		{customerHistoryFieldLabel(
																			change.field,
																			language,
																		)}
																	</dt>
																	<dd>
																		{customerHistoryFieldValue(
																			change.field,
																			change[side],
																			language,
																			side === "before"
																				? change.beforeProductPaths
																				: change.afterProductPaths,
																		)}
																	</dd>
																</div>
															))}
														</dl>
													</section>
												))}
											</div>
										) : (
											<SimpleTable
												columns={[
													{
														header: zh
															? localizeUiText(language, "移入原因")
															: "Reason",
													},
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
												]}
											>
												<SimpleTableRow>
													<TableCell>{row.reason || "—"}</TableCell>
													<TableCell>{row.previousOwnerName || "—"}</TableCell>
													<TableCell>{row.nextOwnerName || "—"}</TableCell>
												</SimpleTableRow>
											</SimpleTable>
										)}
									</AccordionContent>
								</AccordionItem>
							))}
						</Accordion>
						{data.rows.length === 0 ? (
							<p>
								{zh
									? localizeUiText(language, "暂无已记录的操作历史")
									: "No recorded history"}
							</p>
						) : null}
						<div data-slot="record-pagination">
							<p>
								{zh
									? localizeUiText(language, {
											parts: ["第 ", " 页"],
											values: [cursors.length],
										})
									: `Page ${cursors.length}`}
							</p>
							<Button
								variant="outline"
								disabled={cursors.length <= 1 || query.isFetching}
								onClick={() => setCursors((previous) => previous.slice(0, -1))}
							>
								{zh
									? localizeUiText(language, "上一页操作历史")
									: "Previous history"}
							</Button>
							<Button
								variant="outline"
								disabled={!data.nextCursor || query.isFetching}
								onClick={() => {
									if (data.nextCursor)
										setCursors((previous) => [...previous, data.nextCursor]);
								}}
							>
								{zh
									? localizeUiText(language, "下一页操作历史")
									: "Next history"}
							</Button>
						</div>
					</>
				) : null}
			</CardContent>
		</Card>
	);
}
