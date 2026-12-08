import {
	PDF_EDIT_MAX_TEXT_LENGTH,
	type PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { Label } from "@crm/ui/components/label";
import { Textarea } from "@crm/ui/components/textarea";
import { useId, type RefObject } from "react";
import { useLanguage } from "@/lib/i18n";
import { dateText } from "./editor-state";

export function NumberField({
	label,
	value,
	min,
	max,
	step,
	integer = false,
	onChange,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	integer?: boolean;
	onChange: (value: number) => void;
}) {
	const id = useId();
	return (
		<div className="grid gap-2">
			<Label htmlFor={id}>{label}</Label>
			<Input
				key={value}
				id={id}
				type="number"
				defaultValue={value}
				min={min}
				max={max}
				step={step}
				onBlur={(e) => {
					const number = e.currentTarget.valueAsNumber;
					if (
						Number.isFinite(number) &&
						(!integer || Number.isInteger(number)) &&
						number >= min &&
						number <= max &&
						number !== value
					)
						onChange(number);
					else e.currentTarget.value = String(value);
				}}
				onKeyDown={(e) => {
					if (e.key === "Enter") e.currentTarget.blur();
				}}
			/>
		</div>
	);
}

export function dateParts(text: string) {
	const match =
		/^(\d{4})年(\d{1,2})月(\d{1,2})日$/.exec(text) ??
		/^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
	if (!match) return null;
	const date = new Date(
		Number(match[1]),
		Number(match[2]) - 1,
		Number(match[3]),
	);
	return date.getFullYear() === Number(match[1]) &&
		date.getMonth() + 1 === Number(match[2]) &&
		date.getDate() === Number(match[3])
		? date
		: null;
}

export function DateFormat({
	date,
	iso,
	onChange,
}: {
	date: Date;
	iso: boolean;
	onChange: (iso: boolean) => void;
}) {
	const { t } = useLanguage();
	return (
		<fieldset className="flex flex-wrap gap-1">
			<legend>{t("pdfEditor.dateFormat")}</legend>
			{[false, true].map((value) => (
				<Button
					key={String(value)}
					size="xs"
					variant={iso === value ? "outline" : "ghost"}
					aria-label={dateText(date, value)}
					aria-pressed={iso === value}
					onClick={() => onChange(value)}
				>
					{dateText(date, value)}
				</Button>
			))}
		</fieldset>
	);
}

export function Properties({
	element,
	onChange,
	onDelete,
	textRef,
}: {
	element: PdfEditElement;
	onChange: (el: PdfEditElement) => void;
	onDelete: () => void;
	textRef: RefObject<HTMLTextAreaElement | null>;
}) {
	const { t } = useLanguage();
	const id = useId();
	const date = element.kind === "text" && dateParts(element.text);
	return (
		<>
			{element.kind === "text" && (
				<>
					<Label htmlFor={id}>{t("pdfEditor.text")}</Label>
					<Textarea
						ref={textRef}
						id={id}
						value={element.text}
						maxLength={PDF_EDIT_MAX_TEXT_LENGTH}
						onChange={(e) =>
							onChange({
								...element,
								text: e.target.value
									.replace(/\r?\n/g, "\r\n")
									.slice(0, PDF_EDIT_MAX_TEXT_LENGTH),
							})
						}
					/>
					{date && (
						<DateFormat
							date={date}
							iso={element.text.includes("-")}
							onChange={(iso) =>
								onChange({ ...element, text: dateText(date, iso) })
							}
						/>
					)}
					<NumberField
						label={t("pdfEditor.size")}
						min={4}
						max={144}
						value={element.fontSize}
						step={1}
						onChange={(fontSize) => onChange({ ...element, fontSize })}
					/>
					<NumberField
						label={t("pdfEditor.lineHeight")}
						min={0.8}
						max={3}
						step={0.05}
						value={element.lineHeight}
						onChange={(lineHeight) => onChange({ ...element, lineHeight })}
					/>
					<fieldset className="flex flex-wrap gap-1">
						<legend>{t("pdfEditor.align")}</legend>
						{(["left", "center", "right"] as const).map((align) => (
							<Button
								key={align}
								size="xs"
								variant={align === element.align ? "outline" : "ghost"}
								aria-pressed={element.align === align}
								aria-label={t(`pdfEditor.${align}`)}
								onClick={() => onChange({ ...element, align })}
							>
								{t(`pdfEditor.${align}`)}
							</Button>
						))}
					</fieldset>
				</>
			)}
			{"color" in element && (
				<>
					<Label htmlFor={id + "-color"}>{t("pdfEditor.color")}</Label>
					<Input
						id={id + "-color"}
						type="color"
						value={element.color}
						onChange={(e) => onChange({ ...element, color: e.target.value })}
					/>
				</>
			)}
			{"strokeWidth" in element && (
				<NumberField
					label={t("pdfEditor.stroke")}
					min={0.25}
					max={24}
					step={0.25}
					value={element.strokeWidth}
					onChange={(strokeWidth) => onChange({ ...element, strokeWidth })}
				/>
			)}
			{element.kind === "seal" && (
				<NumberField
					label="旋转角度（度）"
					min={-180}
					max={180}
					step={1}
					value={element.rotation}
					onChange={(rotation) => onChange({ ...element, rotation })}
				/>
			)}
			{"opacity" in element && (
				<NumberField
					label={t("pdfEditor.opacity")}
					min={0.05}
					max={1}
					step={0.05}
					value={element.opacity}
					onChange={(opacity) => onChange({ ...element, opacity })}
				/>
			)}
			<Button
				size="sm"
				variant="outline"
				aria-label={t("common.delete")}
				onClick={onDelete}
			>
				{t("common.delete")}
			</Button>
		</>
	);
}
