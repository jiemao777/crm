"use client";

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
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
	type CommunicationReportRange,
	customerCommunicationAuthorRows,
	customerCommunicationReportRows,
} from "@/lib/customer-communication-report";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";

export function CustomerCommunicationReport({
	companyId,
	range,
}: {
	companyId: string;
	range: CommunicationReportRange;
}) {
	const access = useAccess();
	const zh = useLanguage().language === "zh";
	if (access.pending)
		return <p>{zh ? "正在读取权限" : "Loading permissions"}</p>;
	if (!access.permission)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{access.reason}
					<Button onClick={() => void access.retry()}>
						{zh ? "重试权限" : "Retry permissions"}
					</Button>
				</AlertDescription>
			</Alert>
		);
	if (!access.can("company", "read"))
		return (
			<p>{zh ? "暂无客户报表读取权限" : "You cannot read customer reports"}</p>
		);
	return (
		<Report
			key={JSON.stringify([companyId, range, access.permission])}
			companyId={companyId}
			range={range}
			permission={access.permission}
		/>
	);
}

function Report({
	companyId,
	range,
	permission,
}: {
	companyId: string;
	range: CommunicationReportRange;
	permission: NonNullable<ReturnType<typeof useAccess>["permission"]>;
}) {
	const trpc = useTRPC(),
		zh = useLanguage().language === "zh";
	const [scope, setScope] = useState<"CUSTOMER" | "ALL">("CUSTOMER");
	const { queryKey, queryFn } = trpc.companies.communicationReport.queryOptions(
		{
			companyId: scope === "CUSTOMER" ? companyId : undefined,
			scope,
			...range,
			activityTypes: ["NOTE", "CALL", "EMAIL", "MEETING"],
		},
	);
	const query = useQuery({
		queryKey: [...queryKey, permission],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Communication report is unavailable");
			return queryFn({ ...context, queryKey });
		},
		staleTime: 0,
	});
	const data = query.error ? undefined : query.data;
	const rows = data ? customerCommunicationReportRows(data, data.trend) : [];
	const authorRows = data
		? customerCommunicationAuthorRows(data.authors, data.authorCustomerTotals)
		: [];
	return (
		<Card>
			<CardHeader>
				<CardTitle>{zh ? "客户跟进趋势" : "Customer followup trend"}</CardTitle>
			</CardHeader>
			<CardContent>
				<Select
					value={scope}
					onValueChange={(value) => {
						if (value === "CUSTOMER" || value === "ALL") setScope(value);
					}}
				>
					<SelectTrigger aria-label={zh ? "查看范围" : "Report scope"}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="CUSTOMER">
							{zh ? "当前客户" : "Current customer"}
						</SelectItem>
						<SelectItem value="ALL">
							{zh ? "所有范围" : "All readable customers"}
						</SelectItem>
					</SelectContent>
				</Select>
				<p>
					{zh
						? scope === "CUSTOMER"
							? "报表展示当前客户的授权邮件发送及人工跟进记录。"
							: "报表展示当前有权限读取的私海客户邮件发送及人工跟进记录。"
						: scope === "CUSTOMER"
							? "Authorized sent emails and manual followups for this customer."
							: "Authorized sent emails and manual followups across readable private customers."}
				</p>
				<p>
					{new Date(range.from).toLocaleString(zh ? "zh-CN" : "en-US", {
						timeZone: range.timezone,
					})}{" "}
					—{" "}
					{new Date(new Date(range.until).getTime() - 1).toLocaleString(
						zh ? "zh-CN" : "en-US",
						{ timeZone: range.timezone },
					)}{" "}
					· {range.timezone}
				</p>
				<p>
					{zh
						? "人工跟进包括笔记、电话、手动邮件及会议记录。聊天及 EDM 统计尚未连接。"
						: "Manual followups include notes, calls, manual emails and meetings. Chat and EDM statistics are not connected yet."}
				</p>
				{query.isPending ? (
					<p>{zh ? "正在读取报表" : "Loading report"}</p>
				) : null}
				{query.error ? (
					<Alert variant="destructive">
						<AlertDescription>
							{query.error.message}
							<Button variant="outline" onClick={() => void query.refetch()}>
								{zh ? "重试报表" : "Retry report"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{data && !data.availability.followups ? (
					<p>
						{zh
							? "暂无跟进统计读取权限"
							: "You cannot read followup statistics"}
					</p>
				) : null}
				{data && !data.availability.mail ? (
					<p>
						{zh ? "暂无邮件统计读取权限" : "You cannot read email statistics"}
					</p>
				) : null}
				{data ? (
					<Tabs defaultValue="time">
						<TabsList>
							<TabsTrigger value="time">{zh ? "跟进时间" : "Time"}</TabsTrigger>
							<TabsTrigger value="author">
								{zh ? "跟进人" : "Author"}
							</TabsTrigger>
						</TabsList>
						<TabsContent value="time">
							<SimpleTable
								columns={[
									{ header: zh ? "跟进时间" : "Period" },
									{ header: zh ? "发送聊天数" : "Sent chats" },
									{ header: zh ? "发送邮件数" : "Sent emails" },
									{ header: zh ? "发送EDM数" : "Sent EDM" },
									{ header: zh ? "写跟进数" : "Manual followups" },
								]}
							>
								{rows.map((row) => (
									<SimpleTableRow key={row.period}>
										<TableCell>{row.period}</TableCell>
										<TableCell>—</TableCell>
										<TableCell>
											{data.availability.mail ? row.sentEmails : "—"}
										</TableCell>
										<TableCell>—</TableCell>
										<TableCell>
											{data.availability.followups ? row.followups : "—"}
										</TableCell>
									</SimpleTableRow>
								))}
							</SimpleTable>
						</TabsContent>
						<TabsContent value="author">
							<p>
								{zh
									? "邮件仅归属到已授权并确认成功的发送记录；其他邮件显示未确认发送人。客户数按当前查看范围去重统计。"
									: "Emails are attributed only through authorized confirmed send records; other senders remain unconfirmed. Customer counts are distinct within the selected scope."}
							</p>
							<SimpleTable
								columns={[
									{ header: zh ? "跟进人" : "Author" },
									{ header: zh ? "发送邮件数" : "Sent emails" },
									{ header: zh ? "发送邮件客户数" : "Customers emailed" },
									{ header: zh ? "写跟进记录数" : "Manual followups" },
									{ header: zh ? "写跟进记录客户数" : "Customers followed up" },
								]}
							>
								{authorRows.map((row) => (
									<SimpleTableRow key={row.actorId ?? "unknown"}>
										<TableCell>
											{row.actorName ??
												(zh ? "未确认发送人" : "Unconfirmed sender")}
										</TableCell>
										<TableCell>
											{data.availability.mail ? row.sentEmails : "—"}
										</TableCell>
										<TableCell>
											{data.availability.mail ? row.sentEmailCustomers : "—"}
										</TableCell>
										<TableCell>
											{data.availability.followups ? row.followups : "—"}
										</TableCell>
										<TableCell>
											{data.availability.followups
												? row.followupCustomers
												: "—"}
										</TableCell>
									</SimpleTableRow>
								))}
							</SimpleTable>
							{authorRows.length === 0 ? (
								<p>
									{zh
										? "暂无可读取的跟进人数据"
										: "No readable author statistics"}
								</p>
							) : null}
						</TabsContent>
					</Tabs>
				) : null}
			</CardContent>
		</Card>
	);
}
