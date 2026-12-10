"use client";

import { useId } from "react";
import { Field, FieldDescription, FieldLabel } from "./field";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "./select";

export function MailSettingSelect({
	label,
	description,
	value,
	choices,
	onChange,
	disabled,
	orientation = "vertical",
}: {
	label: string;
	description?: string;
	value: string;
	choices: { value: string; label: string }[];
	onChange: (value: string) => void;
	disabled?: boolean;
	orientation?: "vertical" | "setting";
}) {
	const id = useId();
	return (
		<Field orientation={orientation}>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Select value={value} onValueChange={onChange} disabled={disabled}>
				<SelectTrigger id={id}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectGroup>
						{choices.map((choice) => (
							<SelectItem key={choice.value} value={choice.value}>
								{choice.label}
							</SelectItem>
						))}
					</SelectGroup>
				</SelectContent>
			</Select>
			{description && <FieldDescription>{description}</FieldDescription>}
		</Field>
	);
}
