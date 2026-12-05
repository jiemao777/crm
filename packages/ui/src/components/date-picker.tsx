"use client";

import CalendarGlyph from "@carbon/icons-react/es/Calendar";
import { Button } from "@crm/ui/components/button";
import { Calendar } from "@crm/ui/components/calendar";
import { Icon } from "@crm/ui/components/icon";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { selectTriggerVariants } from "@crm/ui/components/select";
import { formatDay, fromDay, toDay } from "@crm/ui/lib/format";
import { cn } from "@crm/ui/lib/utils";
import type { VariantProps } from "class-variance-authority";
import { useState } from "react";
import { enUS, zhCN, zhTW } from "react-day-picker/locale";

export type DatePickerProps = {
	id?: string;
	value: string | null | undefined;
	onChange: (next: string) => void;
	placeholder?: string;
	clearLabel?: string;
	locale?: "en-US" | "zh-CN" | "zh-TW";
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
} & VariantProps<typeof selectTriggerVariants>;

export function DatePicker({
	id,
	value,
	onChange,
	placeholder = "Select a date",
	clearLabel = "Clear",
	locale,
	variant,
	defaultOpen = false,
	onOpenChange,
}: DatePickerProps) {
	const [open, setOpen] = useState(defaultOpen);
	const selected = fromDay(value);
	const calendarLocale =
		locale === "zh-CN" ? zhCN : locale === "zh-TW" ? zhTW : enUS;
	const thisYear = new Date().getFullYear();

	const choose = (next: string) => {
		setOpen(false);
		if (next !== (value ?? "")) onChange(next);
		onOpenChange?.(false);
	};

	return (
		<Popover
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				onOpenChange?.(next);
			}}
		>
			<PopoverTrigger asChild>
				<button
					type="button"
					id={id}
					data-slot="date-picker-trigger"
					data-size="default"
					data-placeholder={selected ? undefined : ""}
					className={cn(selectTriggerVariants({ variant }), "w-full")}
				>
					<span className="line-clamp-1">
						{selected ? formatDay(value, locale) : placeholder}
					</span>
					<Icon
						icon={CalendarGlyph}
						className="size-4 text-muted-foreground transition-opacity"
					/>
				</button>
			</PopoverTrigger>
			<PopoverContent size="fit" align="start">
				<Calendar
					mode="single"
					locale={calendarLocale}
					selected={selected}
					startMonth={new Date(thisYear - 10, 0)}
					endMonth={new Date(thisYear + 10, 11)}
					defaultMonth={selected}
					onSelect={(next) => choose(next ? toDay(next) : "")}
					captionLayout="dropdown"
					autoFocus
				/>
				{selected ? (
					<div className="border-t p-1">
						<Button
							variant="ghost"
							size="sm"
							className="w-full justify-start"
							onClick={() => choose("")}
						>
							{clearLabel}
						</Button>
					</div>
				) : null}
			</PopoverContent>
		</Popover>
	);
}
