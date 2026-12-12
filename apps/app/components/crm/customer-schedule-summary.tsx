"use client";

import { Button } from "@crm/ui/components/button";
import {
	CustomerSummary,
	CustomerSummaryAction,
} from "@crm/ui/components/customer-workspace";
import { useState } from "react";
import { scheduleRangeLabel } from "@/lib/schedule-range";

export type CustomerScheduleRow = {
	id: string;
	source: string;
	title: string | null;
	startsAt: string | Date;
	endsAt: string | Date;
	isAllDay: boolean;
};

export function CustomerScheduleSummary({
	title,
	action,
	rows,
	language,
	locale,
	onOpen,
	text,
	now,
	children,
}: {
	title: string;
	action?: React.ReactNode;
	rows: CustomerScheduleRow[];
	language: "zh" | "zh-Hant" | "en";
	locale: string;
	onOpen: (schedule: { id: string; title: string }) => void;
	text: (zh: string, en: string) => string;
	now?: Date;
	children?: React.ReactNode;
}) {
	const [expanded, setExpanded] = useState(false);
	const visibleRows = expanded ? rows : rows.slice(0, 3);
	const visible = rows.length > 0;
	const reference = now ?? new Date();
	const timeZone = visible
		? Intl.DateTimeFormat().resolvedOptions().timeZone
		: undefined;
	return (
		<CustomerSummary
			title={title}
			action={action}
			fields={
				visible
					? visibleRows.map((row) => {
							const label =
								row.title ?? text("未命名日程", "Untitled schedule");
							const range = scheduleRangeLabel(row, {
								locale,
								language,
								now: reference,
								timeZone,
							});
							return {
								id: `${row.source}:${row.id}`,
								label,
								value:
									row.source === "NATIVE" ? (
										<CustomerSummaryAction
											aria-label={`${text("查看日程：", "View schedule: ")}${label}`}
											onClick={() => onOpen({ id: row.id, title: label })}
										>
											{range}
										</CustomerSummaryAction>
									) : (
										range
									),
							};
						})
					: []
			}
		>
			{rows.length > 3 ? (
				<Button
					variant="link"
					size="sm"
					className="self-start"
					aria-expanded={expanded}
					onClick={() => setExpanded(!expanded)}
				>
					{expanded
						? text("收起", "Show less")
						: language === "en"
							? `Show all ${rows.length}`
							: `${text("展开全部", "Show all")} ${rows.length} ${text("条", "items")}`}
				</Button>
			) : null}
			{children}
		</CustomerSummary>
	);
}
