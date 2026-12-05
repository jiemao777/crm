"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardAction,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { CustomerAnalyticsMetrics } from "@crm/ui/components/customer-analytics-metrics";
import { CustomerCommunicationTrend } from "@crm/ui/components/customer-communication-trend";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import {
	type CommunicationReportRange,
	customerCommunicationTrendRows,
} from "@/lib/customer-communication-report";
import { customerSalesPeriods } from "@/lib/customer-sales-periods";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { useAccess } from "@/lib/use-access";

type Series = {
	key: "followups" | "sentEmails" | "receivedEmails";
	label: string;
};

export function CustomerCommunicationAnalytics({
	companyId,
	range,
	permission,
	reportPath,
}: {
	companyId: string;
	range: CommunicationReportRange;
	permission: NonNullable<ReturnType<typeof useAccess>["permission"]>;
	reportPath?: string;
}) {
	const trpc = useTRPC(),
		zh = useLanguage().language === "zh";
	const { queryKey, queryFn } =
		trpc.companies.communicationAnalytics.queryOptions({
			companyId,
			from: range.from,
			until: range.until,
			timezone: range.timezone,
			period: range.period,
			weekStartsOn: range.weekStartsOn,
			activityTypes: ["NOTE", "CALL", "EMAIL", "MEETING"],
		});
	const query = useQuery({
		queryKey: [...queryKey, permission],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Communication query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		staleTime: 0,
	});
	const data = query.error ? undefined : query.data;
	const rows = data ? customerCommunicationTrendRows(data, data.trend) : [];
	const chartAvailable = data
		? customerSalesPeriods(
				data.from,
				data.until,
				data.timezone,
				data.period,
				data.weekStartsOn,
			) !== null
		: false;
	const followupSeries: Series[] = [
		...(data?.availability.mail
			? [
					{
						key: "sentEmails" as const,
						label: zh ? "发送邮件数" : "Sent emails",
					},
				]
			: []),
		...(data?.availability.followups
			? [
					{
						key: "followups" as const,
						label: zh ? "写跟进数" : "Manual followups",
					},
				]
			: []),
	];
	const mailSeries: Series[] = [
		{ key: "receivedEmails", label: zh ? "收到邮件数" : "Received emails" },
		{ key: "sentEmails", label: zh ? "发送邮件数" : "Sent emails" },
	];
	const groups = [
		{
			key: "followup",
			title: zh ? "客户跟进趋势" : "Customer followup trend",
			series: followupSeries,
		},
		...(data?.availability.mail
			? [
					{
						key: "mail",
						title: zh ? "邮件收发趋势" : "Email activity",
						series: mailSeries,
					},
				]
			: []),
	];
	const reportParameters = new URLSearchParams({
		from: range.from,
		until: range.until,
		timezone: range.timezone,
		period: range.period,
		weekStartsOn: String(range.weekStartsOn),
	});
	return (
		<>
			<Card>
				<CardHeader>
					<CardTitle>{zh ? "沟通情况" : "Communication"}</CardTitle>
				</CardHeader>
				<CardContent>
					<p data-slot="customer-analytics-note">
						{zh
							? "使用已查询的日期范围和时间粒度。跟进按发生时间统计，未填写时使用创建时间；邮件按发送时间统计。"
							: "Uses the applied date range and period. Followups use occurrence time, or creation time when absent; emails use sent time."}
					</p>
					{query.isPending ? (
						<p>{zh ? "正在读取沟通数据" : "Loading communication data"}</p>
					) : null}
					{query.error ? (
						<Alert variant="destructive">
							<AlertDescription>
								{query.error.message}
								<Button variant="outline" onClick={() => void query.refetch()}>
									{zh ? "重试沟通统计" : "Retry communication"}
								</Button>
							</AlertDescription>
						</Alert>
					) : null}
					{data && !data.availability.followups ? (
						<p>
							{zh
								? "暂无读取客户跟进统计的权限"
								: "You cannot read followup statistics"}
						</p>
					) : null}
					{data && !data.availability.mail ? (
						<p>
							{zh
								? "暂无读取邮件统计的权限"
								: "You cannot read email statistics"}
						</p>
					) : null}
				</CardContent>
			</Card>
			{data
				? groups
						.filter((group) => group.series.length > 0)
						.map((group) => (
							<Card key={group.key}>
								<CardHeader>
									<CardTitle>{group.title}</CardTitle>
									{group.key === "followup" && reportPath ? (
										<CardAction>
											<Button asChild variant="link">
												<a href={reportPath + "?" + reportParameters}>
													{zh ? "查看详情" : "View details"}
												</a>
											</Button>
										</CardAction>
									) : null}
								</CardHeader>
								<CardContent>
									{group.key === "followup" ? (
										<p data-slot="customer-analytics-note">
											{zh
												? "聊天及 EDM 统计尚未连接。"
												: "Chat and EDM statistics are not connected yet."}
										</p>
									) : null}
									{group.series.every((item) =>
										rows.every((row) => row[item.key] === "0"),
									) ? (
										<p>
											{zh
												? "所选日期范围内暂无可读取的记录"
												: "No readable records in the selected date range"}
										</p>
									) : null}
									{chartAvailable ? (
										<CustomerCommunicationTrend
											rows={rows}
											series={group.series}
										/>
									) : (
										<>
											<p>
												{zh
													? "日期范围较长，请选择更大的时间粒度查看图表。下表保留所有有记录的期间。"
													: "Choose a larger period to display the chart. The table includes every period with records."}
											</p>
											<SimpleTable
												columns={[
													{ header: zh ? "期间" : "Period" },
													...group.series.map((item) => ({
														header: item.label,
													})),
												]}
											>
												{rows.map((row) => (
													<SimpleTableRow key={row.period}>
														<TableCell>{row.period}</TableCell>
														{group.series.map((item) => (
															<TableCell key={item.key}>
																{row[item.key]}
															</TableCell>
														))}
													</SimpleTableRow>
												))}
											</SimpleTable>
										</>
									)}

									<CustomerAnalyticsMetrics
										items={group.series.map((item) => ({
											label: item.label,
											value: rows
												.reduce(
													(sum, row) => sum + BigInt(row[item.key]),
													BigInt(0),
												)
												.toString(),
										}))}
									/>
								</CardContent>
							</Card>
						))
				: null}
		</>
	);
}
