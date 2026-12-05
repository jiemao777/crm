"use client";

import Add from "@carbon/icons-react/es/Add";
import ChevronDown from "@carbon/icons-react/es/ChevronDown";
import Close from "@carbon/icons-react/es/Close";
import { Button } from "@crm/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";

export type CustomerFilterFieldKind =
	| "text"
	| "tags"
	| "select"
	| "number"
	| "country"
	| "source"
	| "date"
	| "boolean";

export type CustomerFilterField = {
	id: string;
	label: string;
	kind: CustomerFilterFieldKind;
	options?: readonly { value: string; label: string }[];
};

export type CustomerFilterCondition = {
	field: string;
	operator: string;
	value?: string;
	values?: string[];
	from?: string;
	to?: string;
};

export type CustomerFilterGroup = {
	conjunction: "and" | "or";
	conditions: CustomerFilterCondition[];
};

export type CustomerFilterAdvancedLabels = {
	logic: string;
	allOf: string;
	anyOf: string;
	select: string;
	add: string;
	remove: string;
	empty: string;
	from: string;
	to: string;
	value: string;
	none: string;
	operators: Record<string, string>;
};

const OPERATORS: Record<CustomerFilterFieldKind, readonly string[]> = {
	text: ["contains", "not_contains", "equals", "not_equals"],
	tags: ["has_any", "has_all", "none_of"],
	select: ["equals", "not_equals", "is_null", "not_null"],
	number: ["equals", "not_equals"],
	country: ["equals", "is_null", "not_null"],
	source: ["equals", "not_equals"],
	date: ["before", "after", "between"],
	boolean: ["is_true", "is_false"],
};

const NEEDS_VALUE = new Set(["contains", "not_contains", "equals", "not_equals"]);
const NEEDS_VALUES = new Set(["has_any", "has_all", "none_of"]);
const NEEDS_DATE = new Set(["before", "after", "between"]);

export function customerFilterOperators(field: CustomerFilterField) {
	return OPERATORS[field.kind];
}

export function customerFilterDefaultCondition(
	field: CustomerFilterField,
): CustomerFilterCondition {
	const operator = OPERATORS[field.kind][0] ?? "equals";
	return {
		field: field.id,
		operator,
		...(NEEDS_VALUES.has(operator) ? { values: [] } : {}),
		...(NEEDS_DATE.has(operator)
			? { from: new Date().toISOString().slice(0, 10) }
			: {}),
	};
}

export function CustomerFilterAdvanced({
	value,
	onChange,
	fields,
	labels,
}: {
	value: CustomerFilterGroup;
	onChange: (next: CustomerFilterGroup) => void;
	fields: readonly CustomerFilterField[];
	labels: CustomerFilterAdvancedLabels;
}) {
	const operatorLabel = (operator: string) =>
		labels.operators[operator] ?? operator;
	const update = (index: number, patch: Partial<CustomerFilterCondition>) => {
		onChange({
			...value,
			conditions: value.conditions.map((condition, position) =>
				position === index ? { ...condition, ...patch } : condition,
			),
		});
	};
	const fieldOf = (id: string) =>
		fields.find((field) => field.id === id) ?? fields[0];

	return (
		<div data-slot="customer-filter-advanced">
			<p data-slot="customer-filter-logic-label">{labels.logic}</p>
			<div
				role="radiogroup"
				aria-label={labels.logic}
				className="flex flex-wrap gap-4"
				data-slot="customer-filter-logic"
			>
				{(["and", "or"] as const).map((conjunction) => (
					<label className="flex items-center gap-2" key={conjunction}>
						<input
							type="radio"
							name="customer-filter-conjunction"
							checked={value.conjunction === conjunction}
							onChange={() => onChange({ ...value, conjunction })}
						/>
						<span>{conjunction === "and" ? labels.allOf : labels.anyOf}</span>
					</label>
				))}
			</div>
			<div data-slot="customer-filter-rows">
				{value.conditions.length === 0 ? (
					<p data-slot="customer-filter-empty">{labels.empty}</p>
				) : null}
				{value.conditions.map((condition, index) => {
					const field = fieldOf(condition.field);
					if (!field) return null;
					const operator = condition.operator;
					return (
						<div
							data-slot="customer-filter-row"
							key={`${condition.field}-${index}`}
						>
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button variant="outline" size="sm" className="justify-between">
										<span className="truncate">{field.label}</span>
										<Icon icon={ChevronDown} data-icon="inline-end" />
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent
									align="start"
									className="max-h-80 min-w-40 overflow-y-auto"
								>
									<DropdownMenuRadioGroup
										value={condition.field}
										onValueChange={(id) => {
											const next = fieldOf(id);
											if (!next) return;
											update(index, {
												...customerFilterDefaultCondition(next),
												field: id,
											});
										}}
									>
										{fields.map((option) => (
											<DropdownMenuRadioItem key={option.id} value={option.id}>
												{option.label}
											</DropdownMenuRadioItem>
										))}
									</DropdownMenuRadioGroup>
								</DropdownMenuContent>
							</DropdownMenu>
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button variant="outline" size="sm" className="justify-between">
										<span className="truncate">{operatorLabel(operator)}</span>
										<Icon icon={ChevronDown} data-icon="inline-end" />
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="start" className="min-w-40">
									<DropdownMenuRadioGroup
										value={operator}
										onValueChange={(next) =>
											update(index, {
												operator: next,
												value: NEEDS_VALUE.has(next)
													? condition.value
													: undefined,
												values: NEEDS_VALUES.has(next)
													? (condition.values ?? [])
													: undefined,
												from: NEEDS_DATE.has(next)
													? (condition.from ??
														new Date().toISOString().slice(0, 10))
													: undefined,
												to: next === "between" ? condition.to : undefined,
											})
										}
									>
										{OPERATORS[field.kind].map((option) => (
											<DropdownMenuRadioItem key={option} value={option}>
												{operatorLabel(option)}
											</DropdownMenuRadioItem>
										))}
									</DropdownMenuRadioGroup>
								</DropdownMenuContent>
							</DropdownMenu>
							<ValueEditor
								field={field}
								condition={condition}
								labels={labels}
								onChange={(patch) => update(index, patch)}
							/>
							<Button
								type="button"
								variant="ghost"
								size="icon-sm"
								aria-label={labels.remove}
								title={labels.remove}
								onClick={() =>
									onChange({
										...value,
										conditions: value.conditions.filter(
											(_, position) => position !== index,
										),
									})
								}
							>
								<Icon icon={Close} />
							</Button>
						</div>
					);
				})}
			</div>
			<Button type="button" variant="link" size="sm" onClick={() => {
				const field = fields[0];
				if (!field) return;
				onChange({
					...value,
					conditions: [...value.conditions, customerFilterDefaultCondition(field)],
				});
			}}>
				<Icon icon={Add} data-icon="inline-start" />
				{labels.add}
			</Button>
		</div>
	);
}

function ValueEditor({
	field,
	condition,
	labels,
	onChange,
}: {
	field: CustomerFilterField;
	condition: CustomerFilterCondition;
	labels: CustomerFilterAdvancedLabels;
	onChange: (patch: Partial<CustomerFilterCondition>) => void;
}) {
	if (NEEDS_DATE.has(condition.operator)) {
		return (
			<div data-slot="customer-filter-dates">
				<Input
					type="date"
					aria-label={labels.from}
					value={condition.from ?? ""}
					onChange={(event) => onChange({ from: event.target.value })}
				/>
				{condition.operator === "between" ? (
					<Input
						type="date"
						aria-label={labels.to}
						value={condition.to ?? ""}
						onChange={(event) => onChange({ to: event.target.value })}
					/>
				) : null}
			</div>
		);
	}
	if (field.kind === "boolean" || !NEEDS_VALUE.has(condition.operator)) {
		return <span data-slot="customer-filter-empty-value">{labels.none}</span>;
	}
	if (NEEDS_VALUES.has(condition.operator)) {
		const selected = condition.values ?? [];
		const options = field.options ?? [];
		const summary = options
			.filter((option) => selected.includes(option.value))
			.map((option) => option.label)
			.join(", ");
		return (
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="outline" size="sm" className="justify-between">
						<span className="truncate">{summary || labels.select}</span>
						<Icon icon={ChevronDown} data-icon="inline-end" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="start"
					className="max-h-80 min-w-40 overflow-y-auto"
				>
					{options.map((option) => (
						<DropdownMenuCheckboxItem
							key={option.value}
							checked={selected.includes(option.value)}
							onCheckedChange={(checked) =>
								onChange({
									values: checked
										? [...selected, option.value]
										: selected.filter((value) => value !== option.value),
								})
							}
						>
							{option.label}
						</DropdownMenuCheckboxItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
		);
	}
	if (
		field.kind === "select" ||
		field.kind === "number" ||
		field.kind === "source"
	) {
		const options = field.options ?? [];
		return (
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="outline" size="sm" className="justify-between">
						<span className="truncate">
							{options.find((option) => option.value === condition.value)?.label ??
								labels.select}
						</span>
						<Icon icon={ChevronDown} data-icon="inline-end" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="start"
					className="max-h-80 min-w-40 overflow-y-auto"
				>
					<DropdownMenuRadioGroup
						value={condition.value ?? ""}
						onValueChange={(next) => onChange({ value: next })}
					>
						{options.map((option) => (
							<DropdownMenuRadioItem key={option.value} value={option.value}>
								{option.label}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>
		);
	}
	return (
		<Input
			data-slot="customer-filter-value"
			value={condition.value ?? ""}
			placeholder={labels.value}
			onChange={(event) => onChange({ value: event.target.value })}
		/>
	);
}
