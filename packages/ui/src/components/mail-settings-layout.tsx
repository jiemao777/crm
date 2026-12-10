import { type ReactNode, useId } from "react";
import { Field, FieldContent, FieldDescription } from "./field";
import { RadioGroup, RadioGroupItem } from "./radio-group";

export function MailSettingsSection({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section
			aria-labelledby={id}
			className="flex min-w-0 flex-col gap-4 border-t pt-5 first:border-0 first:pt-0"
		>
			<h2 id={id} className="text-base font-semibold">
				{title}
			</h2>
			{children}
		</section>
	);
}

export function MailSettingRadio({
	label,
	description,
	value,
	choices,
	disabled,
	onChange,
}: {
	label: string;
	description?: string;
	value: string;
	choices: { value: string; label: string }[];
	disabled?: boolean;
	onChange: (value: string) => void;
}) {
	const id = useId();
	return (
		<Field orientation="setting">
			<span id={id} className="text-sm font-medium">
				{label}
			</span>
			<FieldContent>
				<RadioGroup
					aria-labelledby={id}
					aria-describedby={description ? `${id}-hint` : undefined}
					value={value}
					onValueChange={onChange}
					disabled={disabled}
					className="flex flex-wrap gap-x-5 gap-y-1"
				>
					{choices.map((choice) => (
						<label
							key={choice.value}
							className="flex min-h-8 items-center gap-2 text-sm"
						>
							<RadioGroupItem
								className="data-[state=checked]:border-primary data-[state=checked]:bg-primary"
								value={choice.value}
								aria-label={choice.label}
							/>
							{choice.label}
						</label>
					))}
				</RadioGroup>
				{description && (
					<FieldDescription id={`${id}-hint`}>{description}</FieldDescription>
				)}
			</FieldContent>
		</Field>
	);
}

export function MailSettingsInlineFields({
	label,
	description,
	children,
}: {
	label: string;
	description: string;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<Field orientation="setting" aria-labelledby={id}>
			<span id={id} className="text-sm font-medium">
				{label}
			</span>
			<FieldContent>
				<div className="flex flex-wrap items-end gap-2 [&>[data-slot=field]]:w-auto [&_[data-slot=field-label]]:sr-only">
					{children}
				</div>
				<FieldDescription>{description}</FieldDescription>
			</FieldContent>
		</Field>
	);
}

export function MailSettingsSaveBar({
	status,
	children,
}: {
	status: string;
	children: ReactNode;
}) {
	return (
		<footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-card py-3">
			<span role="status" className="mr-auto text-xs text-muted-foreground">
				{status}
			</span>
			{children}
		</footer>
	);
}

export function MailSettingsGrid({ children }: { children: ReactNode }) {
	return <div className="grid min-w-0 gap-5 sm:grid-cols-2">{children}</div>;
}
export function MailSettingsActions({ children }: { children: ReactNode }) {
	return (
		<div className="flex flex-wrap items-center justify-end gap-2">
			{children}
		</div>
	);
}
export function MailSettingsList({ children }: { children: ReactNode }) {
	return <div className="flex min-w-0 flex-col divide-y">{children}</div>;
}
export function MailSettingsEntry({
	title,
	description,
	actions,
}: {
	title: ReactNode;
	description: ReactNode;
	actions: ReactNode;
}) {
	return (
		<div className="flex min-w-0 flex-wrap items-start justify-between gap-3 py-3">
			<div className="min-w-0 flex-1">
				<p className="break-words font-medium text-sm">{title}</p>
				<p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
					{description}
				</p>
			</div>
			<div className="flex shrink-0 flex-wrap gap-2">{actions}</div>
		</div>
	);
}
