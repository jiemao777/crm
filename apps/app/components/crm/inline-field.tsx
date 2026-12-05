"use client";

import { Button } from "@crm/ui/components/button";
import { EditableValue } from "@crm/ui/components/editable-value";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SOURCED_VALUE, SourcedValue } from "@crm/ui/components/sourced-value";
import { Spinner } from "@crm/ui/components/spinner";
import { cn } from "@crm/ui/lib/utils";
import { useId, useRef, useState } from "react";
import { PROPERTY_LABEL, PROPERTY_ROW } from "@/components/detail-sheet";
import { LocalizedDatePicker as DatePicker } from "@/components/localized-date-picker";
import { InlinePickerField } from "./inline-picker-field";

const ROW = PROPERTY_ROW;
const LABEL = PROPERTY_LABEL;
const CONTROL =
	"h-8 w-full justify-start px-2 font-normal hover:border-input hover:bg-muted/40 border border-transparent";

export function savingField(update: {
	isPending: boolean;
	variables?: { data?: object } | undefined;
}): (field: string) => boolean {
	const fields = update.isPending
		? Object.keys(update.variables?.data ?? {})
		: [];
	return (field) => fields.includes(field);
}

export function InlineField({
	label,
	disabled = false,
	disabledReason,
	value,
	onSave,
	saving = false,
	placeholder,
	type = "text",
	render,
	provenance,
	suggestion,
	presentation = "control",
}: {
	label: string;
	disabled?: boolean;
	disabledReason?: string;
	value: string | null;
	onSave: (next: string) => void;
	saving?: boolean;
	placeholder?: string;
	type?: "text" | "url" | "email" | "tel";
	render?: (value: string) => React.ReactNode;
	provenance?: React.ReactNode;
	suggestion?: React.ReactNode;
	presentation?: "control" | "text";
}) {
	const id = useId();
	const [editing, setEditing] = useState(false);
	const [draft, setDraft] = useState(value ?? "");
	const restoreFocus = useRef(false);

	const commit = () => {
		setEditing(false);
		if (draft.trim() !== (value ?? "")) onSave(draft.trim());
	};

	const shown = saving ? draft.trim() : (value ?? "");

	const sourced = Boolean(provenance) && !editing && shown !== "";

	const control =
		editing && !disabled ? (
			<Input
				data-inline-edit={presentation === "text" ? "true" : undefined}
				disabled={disabled}
				id={id}
				type={type}
				autoFocus
				value={draft}
				placeholder={placeholder}
				onChange={(event) => setDraft(event.target.value)}
				onBlur={commit}
				onKeyDown={(event) => {
					if (
						event.nativeEvent.isComposing ||
						event.nativeEvent.keyCode === 229
					) {
						return;
					}
					if (event.key === "Enter") {
						event.preventDefault();
						commit();
					}
					if (event.key === "Escape") {
						event.preventDefault();
						event.stopPropagation();
						if (presentation === "text") restoreFocus.current = true;
						setDraft(value ?? "");
						setEditing(false);
					}
				}}
			/>
		) : presentation === "text" ? (
			<EditableValue
				ref={(node) => {
					if (node && restoreFocus.current) {
						restoreFocus.current = false;
						node.focus();
					}
				}}
				id={id}
				label={label}
				readOnly={disabled}
				reason={disabledReason}
				saving={saving}
				value={
					shown ? (
						<span className={cn(sourced && SOURCED_VALUE)}>
							{render ? render(shown) : shown}
						</span>
					) : null
				}
				onEdit={() => {
					setDraft(value ?? "");
					setEditing(true);
				}}
			/>
		) : (
			<Button
				disabled={disabled}
				title={disabled ? disabledReason : undefined}
				variant="ghost"
				size="sm"
				className={CONTROL}
				onClick={() => {
					setDraft(value ?? "");
					setEditing(true);
				}}
			>
				{saving ? <Spinner /> : null}
				{shown ? (
					<span className={cn("truncate", sourced && SOURCED_VALUE)}>
						{render ? render(shown) : shown}
					</span>
				) : (
					<span className="truncate text-muted-foreground">
						{placeholder ?? <EmptyCellValue />}
					</span>
				)}
			</Button>
		);

	const body =
		sourced && provenance ? (
			<SourcedValue source={provenance}>{control}</SourcedValue>
		) : (
			control
		);

	if (!suggestion) {
		return (
			<div className={ROW}>
				<label htmlFor={id} className={LABEL}>
					{label}
				</label>
				{body}
			</div>
		);
	}

	return (
		<div className={cn(ROW, "items-start")}>
			<label htmlFor={id} className={cn(LABEL, "pt-2")}>
				{label}
			</label>
			<div className="min-w-0">
				{body}
				{suggestion}
			</div>
		</div>
	);
}

export function InlineDateField({
	label,
	value,
	onSave,
	saving = false,
	placeholder = "—",
	disabled = false,
	presentation = "control",
}: {
	label: string;
	value: string | null;
	onSave: (next: string) => void;
	saving?: boolean;
	placeholder?: string;
	disabled?: boolean;
	presentation?: "control" | "text";
}) {
	const id = useId();
	if (presentation === "text")
		return (
			<InlinePickerField
				label={label}
				value={value?.slice(0, 10)}
				disabled={disabled}
				saving={saving}
			>
				{({ id, finish }) => (
					<DatePicker
						id={id}
						value={value?.slice(0, 10) ?? null}
						defaultOpen
						onOpenChange={(open) => {
							if (!open) finish(true);
						}}
						onChange={onSave}
					/>
				)}
			</InlinePickerField>
		);

	return (
		<div className={ROW}>
			<label htmlFor={id} className={LABEL}>
				{label}
			</label>
			<div className="flex min-w-0 items-center gap-1.5">
				<DatePicker
					id={id}
					variant="ghost"
					value={value?.slice(0, 10) ?? null}
					placeholder={placeholder}
					onChange={onSave}
				/>
				{saving ? <Spinner /> : null}
			</div>
		</div>
	);
}

export function InlineSelectField({
	label,
	disabled = false,
	disabledReason,
	value,
	options,
	onSave,
	placeholder = "None",
	presentation = "control",
	displayValue,
}: {
	label: string;
	disabled?: boolean;
	disabledReason?: string;
	value: string;
	options: { value: string; label: string }[];
	onSave: (next: string) => void;
	placeholder?: string;
	presentation?: "control" | "text";
	displayValue?: string | null;
}) {
	const id = useId();
	if (presentation === "text")
		return (
			<InlinePickerField
				label={label}
				value={
					displayValue === undefined
						? options.find((option) => option.value === value)?.label
						: displayValue
				}
				disabled={disabled}
				disabledReason={disabledReason}
			>
				{({ id, finish }) => (
					<Select
						value={value}
						defaultOpen
						onOpenChange={(open) => {
							if (!open) finish(true);
						}}
						onValueChange={onSave}
					>
						<SelectTrigger id={id} className="w-full">
							<SelectValue placeholder={placeholder} />
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{options.map((option) => (
									<SelectItem key={option.value} value={option.value}>
										{option.label}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				)}
			</InlinePickerField>
		);

	return (
		<div
			className={ROW}
			data-empty={
				value === "" || value === "unassigned" || value === "__unset_owner__"
					? true
					: undefined
			}
		>
			<label htmlFor={id} className={LABEL}>
				{label}
			</label>
			<Select disabled={disabled} value={value} onValueChange={onSave}>
				<SelectTrigger
					title={disabled ? disabledReason : undefined}
					id={id}
					variant="ghost"
					className="w-full"
				>
					<SelectValue placeholder={placeholder} />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}
