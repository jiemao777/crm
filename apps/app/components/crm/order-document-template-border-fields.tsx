"use client";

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
import { z } from "zod";

const lineTypes = [
	"thin",
	"medium",
	"thick",
	"double",
	"dotted",
	"dashed",
	"hair",
	"dashDot",
	"dashDotDot",
	"mediumDashed",
	"mediumDashDot",
	"mediumDashDotDot",
	"slantDashDot",
] as const;
const lineLabels = [
	"细线",
	"中线",
	"粗线",
	"双线",
	"点线",
	"虚线",
	"极细线",
	"点划线",
	"双点划线",
	"中虚线",
	"中点划线",
	"中双点划线",
	"斜点划线",
];
const border = z
	.object({
		style: z.enum(lineTypes),
		color: z.string().regex(/^#[0-9a-f]{6}$/i),
	})
	.strict()
	.nullable();
export const templateBorderEdits = z
	.object({
		top: border.optional(),
		right: border.optional(),
		bottom: border.optional(),
		left: border.optional(),
	})
	.strict()
	.refine((value) => Object.values(value).some((side) => side !== undefined));
type Borders = z.infer<typeof templateBorderEdits>;

export function OrderDocumentTemplateBorderFields({
	value,
	onChange,
	disabled,
	zh,
}: {
	value: Borders | undefined;
	onChange: (value: Borders | undefined) => void;
	disabled: boolean;
	zh: boolean;
}) {
	const id = useId();
	return (
		<>
			{(["top", "right", "bottom", "left"] as const).map((side) => {
				const selected = value?.[side];
				const label = zh
					? {
							top: "上边框",
							right: "右边框",
							bottom: "下边框",
							left: "左边框",
						}[side]
					: `${side} border`;
				const update = (next: Borders[typeof side]) => {
					const changed = { ...value, [side]: next };
					onChange(
						Object.values(changed).some((entry) => entry !== undefined)
							? changed
							: undefined,
					);
				};
				return (
					<Field key={side}>
						<FieldLabel>{label}</FieldLabel>
						<Select
							value={
								selected === undefined
									? "keep"
									: selected === null
										? "none"
										: selected.style
							}
							disabled={disabled}
							onValueChange={(next) => {
								if (next === "keep") update(undefined);
								else if (next === "none") update(null);
								else {
									const parsed = z.enum(lineTypes).safeParse(next);
									if (parsed.success)
										update({
											style: parsed.data,
											color: selected?.color ?? "#000000",
										});
								}
							}}
						>
							<SelectTrigger aria-label={label}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="keep">
									{zh ? "保留原边框" : "Keep original"}
								</SelectItem>
								<SelectItem value="none">
									{zh ? "清除边框" : "Clear border"}
								</SelectItem>
								{lineTypes.map((line, index) => (
									<SelectItem key={line} value={line}>
										{zh ? lineLabels[index] : line}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						{selected ? (
							<>
								<FieldLabel htmlFor={`${id}-${side}`}>
									{label} {zh ? "颜色" : "color"}
								</FieldLabel>
								<Input
									id={`${id}-${side}`}
									value={selected.color}
									disabled={disabled}
									onChange={(event) =>
										update({ ...selected, color: event.target.value })
									}
								/>
							</>
						) : null}
					</Field>
				);
			})}
		</>
	);
}
