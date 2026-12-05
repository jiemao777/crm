"use client";

import { Button } from "@crm/ui/components/button";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import type { RouterOutputs } from "@/lib/trpc/types";

type Reminder =
	RouterOutputs["companies"]["scheduleDetail"]["reminders"][number];
export type ReminderRow = {
	id: string;
	rule: Reminder | null;
	customAt: string;
};

function localDate(value: string) {
	const date = new Date(value);
	return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
		.toISOString()
		.slice(0, 19);
}

export function reminderRows(rules: Reminder[]): ReminderRow[] {
	return (rules.length ? rules : [null]).map((rule, index) => ({
		id: String(index),
		rule,
		customAt: rule?.kind === "ABSOLUTE" ? localDate(rule.at) : "",
	}));
}

export function reminderValues(
	rows: ReminderRow[],
	allDay: boolean,
	zh: boolean,
): Reminder[] {
	const rules: Reminder[] = [];
	for (const row of rows) {
		if (!row.rule) continue;
		let rule = row.rule;
		if (rule.kind === "ABSOLUTE") {
			const date = new Date(row.customAt);
			if (!row.customAt || !Number.isFinite(date.getTime()))
				throw new Error(
					zh
						? "请填写有效的自定义提醒时间"
						: "Enter a valid custom reminder time",
				);
			rule = {
				kind: "ABSOLUTE",
				at:
					rule.at && localDate(rule.at) === row.customAt
						? rule.at
						: date.toISOString(),
			};
		} else if (allDay ? rule.kind !== "ALL_DAY" : rule.kind !== "BEFORE_START")
			throw new Error(
				zh
					? "切换全天后，请重新选择对应的提醒方式"
					: "Choose reminders matching the schedule timing",
			);
		if (rules.some((saved) => JSON.stringify(saved) === JSON.stringify(rule)))
			throw new Error(zh ? "请移除重复的提醒" : "Remove duplicate reminders");
		rules.push(rule);
	}
	return rules;
}

export function CustomerScheduleReminderSettings({
	rows,
	onChange,
	allDay,
	disabled,
	zh,
}: {
	rows: ReminderRow[];
	onChange: (rows: ReminderRow[]) => void;
	allDay: boolean;
	disabled: boolean;
	zh: boolean;
}) {
	const options = allDay ? [0, 1, 2, 7] : [0, 5, 15, 30, 60, 120];
	return (
		<>
			{rows.map((row, index) => {
				const rule = row.rule;
				const compatible =
					!rule ||
					rule.kind === "ABSOLUTE" ||
					(allDay ? rule.kind === "ALL_DAY" : rule.kind === "BEFORE_START");
				const preset =
					rule?.kind === "ALL_DAY"
						? rule.time === "09:00" &&
							options.includes(rule.daysBefore) &&
							allDay
						: rule?.kind === "BEFORE_START"
							? !allDay && options.includes(rule.minutes)
							: false;
				const value = !rule
					? "NONE"
					: rule.kind === "ABSOLUTE"
						? "CUSTOM"
						: preset
							? String(rule.kind === "ALL_DAY" ? rule.daysBefore : rule.minutes)
							: "SAVED";
				return (
					<Field key={row.id}>
						<FieldLabel htmlFor={`reminder-${row.id}`}>
							{zh ? `提醒 ${index + 1}` : `Reminder ${index + 1}`}
						</FieldLabel>
						<Select
							value={value}
							disabled={disabled}
							onValueChange={(choice) => {
								if (choice === "SAVED") return;
								const next: Reminder | null =
									choice === "NONE"
										? null
										: choice === "CUSTOM"
											? {
													kind: "ABSOLUTE",
													at: rule?.kind === "ABSOLUTE" ? rule.at : "",
												}
											: allDay
												? {
														kind: "ALL_DAY",
														daysBefore: Number(choice),
														time: "09:00",
													}
												: { kind: "BEFORE_START", minutes: Number(choice) };
								onChange(
									rows.map((item) =>
										item.id === row.id ? { ...item, rule: next } : item,
									),
								);
							}}
						>
							<SelectTrigger id={`reminder-${row.id}`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="NONE">
									{zh ? "不提醒" : "No reminder"}
								</SelectItem>
								{options.map((offset) => (
									<SelectItem key={offset} value={String(offset)}>
										{allDay
											? zh
												? offset === 0
													? "当天 09:00"
													: `提前 ${offset} 天 09:00`
												: `${offset} days before at 09:00`
											: zh
												? offset === 0
													? "开始时"
													: `提前 ${offset} 分钟`
												: `${offset} minutes before`}
									</SelectItem>
								))}
								<SelectItem value="CUSTOM">
									{zh ? "自定义时间" : "Custom time"}
								</SelectItem>
								{value === "SAVED" && (
									<SelectItem value="SAVED">
										{rule?.kind === "ALL_DAY"
											? `${rule.daysBefore} ${zh ? "天前" : "days before"} ${rule.time}`
											: rule?.kind === "BEFORE_START"
												? `${rule.minutes} ${zh ? "分钟前" : "minutes before"}`
												: ""}
									</SelectItem>
								)}
							</SelectContent>
						</Select>
						{!compatible && (
							<p role="alert">
								{zh
									? "此提醒不适用于当前时间模式，请重新选择。"
									: "Choose a reminder for the current timing mode."}
							</p>
						)}
						{rule?.kind === "ABSOLUTE" && (
							<>
								<FieldLabel htmlFor={`custom-reminder-${row.id}`}>
									{zh
										? "自定义提醒时间（浏览器时区）"
										: "Custom reminder time (browser timezone)"}
								</FieldLabel>
								<Input
									id={`custom-reminder-${row.id}`}
									type="datetime-local"
									step={1}
									value={row.customAt}
									disabled={disabled}
									onChange={(event) =>
										onChange(
											rows.map((item) =>
												item.id === row.id
													? { ...item, customAt: event.target.value }
													: item,
											),
										)
									}
								/>
							</>
						)}
						{rows.length > 1 && (
							<Button
								variant="outline"
								disabled={disabled}
								onClick={() =>
									onChange(rows.filter((item) => item.id !== row.id))
								}
							>
								{zh ? "移除此提醒" : "Remove reminder"}
							</Button>
						)}
					</Field>
				);
			})}
			<Button
				variant="outline"
				disabled={disabled || rows.length >= 100}
				onClick={() =>
					onChange([
						...rows,
						{ id: crypto.randomUUID(), rule: null, customAt: "" },
					])
				}
			>
				{zh ? "添加另一条提醒" : "Add another reminder"}
			</Button>
		</>
	);
}
