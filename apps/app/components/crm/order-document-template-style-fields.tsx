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
import { useId } from "react";
import type { z } from "zod";
import {
	OrderDocumentTemplateBorderFields,
	type templateBorderEdits,
} from "./order-document-template-border-fields";

export type TemplateCellStyle = {
	borders?: z.infer<typeof templateBorderEdits>;
	numberFormat?: string;
	rowHeight?: number;
	columnWidth?: number;
	bold?: boolean;
	italic?: boolean;
	underline?: boolean;
	strike?: boolean;
	wrapText?: boolean;
	fontSize?: number;
	fontFamily?: string;
	textColor?: string | null;
	fillColor?: string | null;
	horizontal?: "left" | "center" | "right" | "justify";
	vertical?: "top" | "middle" | "bottom";
};

export function OrderDocumentTemplateStyleFields({
	value,
	onChange,
	disabled,
	zh,
	onAdd,
}: {
	value: TemplateCellStyle;
	onChange: (value: TemplateCellStyle) => void;
	disabled: boolean;
	zh: boolean;
	onAdd: () => void;
}) {
	const id = useId();
	const labels = {
		bold: zh ? "粗体" : "Bold",
		italic: zh ? "斜体" : "Italic",
		underline: zh ? "下划线" : "Underline",
		strike: zh ? "删除线" : "Strikethrough",
		wrapText: zh ? "自动换行" : "Wrap text",
	};
	return (
		<>
			{(["bold", "italic", "underline", "strike", "wrapText"] as const).map(
				(key) => (
					<Field key={key}>
						<FieldLabel>{labels[key]}</FieldLabel>
						<Select
							disabled={disabled}
							value={value[key] === undefined ? "keep" : String(value[key])}
							onValueChange={(next) =>
								onChange({
									...value,
									[key]: next === "keep" ? undefined : next === "true",
								})
							}
						>
							<SelectTrigger aria-label={labels[key]}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="keep">
									{zh ? "保留原格式" : "Keep original"}
								</SelectItem>
								<SelectItem value="true">{zh ? "开启" : "On"}</SelectItem>
								<SelectItem value="false">{zh ? "关闭" : "Off"}</SelectItem>
							</SelectContent>
						</Select>
					</Field>
				),
			)}
			<Field>
				<FieldLabel htmlFor={`${id}-size`}>
					{zh ? "字号（留空保留）" : "Font size (blank keeps original)"}
				</FieldLabel>
				<Input
					id={`${id}-size`}
					type="number"
					min={1}
					max={409}
					disabled={disabled}
					value={value.fontSize ?? ""}
					onChange={(event) =>
						onChange({
							...value,
							fontSize:
								event.target.value === ""
									? undefined
									: Number(event.target.value),
						})
					}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-font`}>
					{zh ? "字体（留空保留）" : "Font family (blank keeps original)"}
				</FieldLabel>
				<Input
					id={`${id}-font`}
					disabled={disabled}
					value={value.fontFamily ?? ""}
					onChange={(event) =>
						onChange({ ...value, fontFamily: event.target.value || undefined })
					}
				/>
			</Field>
			{(["textColor", "fillColor"] as const).map((key) => (
				<Field key={key}>
					<FieldLabel htmlFor={`${id}-${key}`}>
						{key === "textColor"
							? zh
								? "文字颜色（#RRGGBB）"
								: "Text color (#RRGGBB)"
							: zh
								? "填充颜色（#RRGGBB）"
								: "Fill color (#RRGGBB)"}
					</FieldLabel>
					<Input
						id={`${id}-${key}`}
						disabled={disabled}
						value={value[key] ?? ""}
						placeholder="#000000"
						onChange={(event) =>
							onChange({ ...value, [key]: event.target.value || undefined })
						}
					/>
					<Button
						variant="outline"
						disabled={disabled}
						onClick={() => onChange({ ...value, [key]: null })}
					>
						{zh ? "清除颜色" : "Clear color"}
					</Button>
					{value[key] === null ? (
						<p>
							{zh
								? "保存后清除原颜色"
								: "Original color will be cleared on save"}
						</p>
					) : null}
				</Field>
			))}
			<Select
				disabled={disabled}
				value={value.horizontal ?? "keep"}
				onValueChange={(next) => {
					if (
						next === "keep" ||
						next === "left" ||
						next === "center" ||
						next === "right" ||
						next === "justify"
					)
						onChange({
							...value,
							horizontal: next === "keep" ? undefined : next,
						});
				}}
			>
				<SelectTrigger aria-label={zh ? "水平对齐" : "Horizontal alignment"}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="keep">
						{zh ? "保留原对齐" : "Keep alignment"}
					</SelectItem>
					<SelectItem value="left">{zh ? "左对齐" : "Left"}</SelectItem>
					<SelectItem value="center">{zh ? "居中" : "Center"}</SelectItem>
					<SelectItem value="right">{zh ? "右对齐" : "Right"}</SelectItem>
					<SelectItem value="justify">{zh ? "两端对齐" : "Justify"}</SelectItem>
				</SelectContent>
			</Select>
			<Select
				disabled={disabled}
				value={value.vertical ?? "keep"}
				onValueChange={(next) => {
					if (
						next === "keep" ||
						next === "top" ||
						next === "middle" ||
						next === "bottom"
					)
						onChange({
							...value,
							vertical: next === "keep" ? undefined : next,
						});
				}}
			>
				<SelectTrigger aria-label={zh ? "垂直对齐" : "Vertical alignment"}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="keep">
						{zh ? "保留原对齐" : "Keep alignment"}
					</SelectItem>
					<SelectItem value="top">{zh ? "顶部" : "Top"}</SelectItem>
					<SelectItem value="middle">{zh ? "中部" : "Middle"}</SelectItem>
					<SelectItem value="bottom">{zh ? "底部" : "Bottom"}</SelectItem>
				</SelectContent>
			</Select>
			<Field>
				<FieldLabel htmlFor={`${id}-number-format`}>
					{zh ? "数字格式（留空保留）" : "Number format (blank keeps original)"}
				</FieldLabel>
				<Input
					id={`${id}-number-format`}
					disabled={disabled}
					value={value.numberFormat ?? ""}
					placeholder={"#,##0.00 / 0.0% / yyyy-mm-dd"}
					onChange={(event) =>
						onChange({
							...value,
							numberFormat: event.target.value || undefined,
						})
					}
				/>
				<Button
					variant="outline"
					disabled={disabled}
					onClick={() => onChange({ ...value, numberFormat: "General" })}
				>
					{zh ? "恢复常规格式" : "Use General format"}
				</Button>
			</Field>
			{(["rowHeight", "columnWidth"] as const).map((key) => (
				<Field key={key}>
					<FieldLabel htmlFor={`${id}-${key}`}>
						{key === "rowHeight"
							? zh
								? "整行高度（磅，留空保留）"
								: "Whole row height (pt, blank keeps original)"
							: zh
								? "整列宽度（字符，留空保留）"
								: "Whole column width (characters, blank keeps original)"}
					</FieldLabel>
					<Input
						id={`${id}-${key}`}
						type="number"
						min={1}
						max={key === "rowHeight" ? 409.5 : 255}
						disabled={disabled}
						value={value[key] ?? ""}
						onChange={(event) =>
							onChange({
								...value,
								[key]:
									event.target.value === ""
										? undefined
										: Number(event.target.value),
							})
						}
					/>
				</Field>
			))}
			<OrderDocumentTemplateBorderFields
				value={value.borders}
				onChange={(borders) => onChange({ ...value, borders })}
				disabled={disabled}
				zh={zh}
			/>
			<Button variant="outline" disabled={disabled} onClick={onAdd}>
				{zh ? "加入格式修改" : "Add formatting edit"}
			</Button>
		</>
	);
}
