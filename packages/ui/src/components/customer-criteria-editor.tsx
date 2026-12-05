"use client";

import { Button } from "@crm/ui/components/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";

export type CustomerCriteriaValue =
	| {
			kind: "condition";
			field: string;
			operator: string;
			value?: string;
			values?: string[];
			from?: string;
			to?: string;
	  }
	| {
			kind: "group";
			conjunction: "and" | "or";
			children: CustomerCriteriaValue[];
	  };

type Props = {
	value: CustomerCriteriaValue;
	onChange: (value: CustomerCriteriaValue) => void;
	fields: { value: string; label: string }[];
	disabled?: boolean;
	labels: {
		and: string;
		or: string;
		empty: string;
		present: string;
		condition: string;
		group: string;
		remove: string;
	};
};

export function CustomerCriteriaEditor(props: Props) {
	const value: CustomerCriteriaValue =
		props.value.kind === "condition"
			? { kind: "group", conjunction: "and", children: [props.value] }
			: props.value;
	const count = (node: CustomerCriteriaValue): number =>
		node.kind === "condition"
			? 1
			: 1 + node.children.reduce((sum, child) => sum + count(child), 0);
	return (
		<Node {...props} value={value} depth={0} remaining={128 - count(value)} />
	);
}

function Node({
	value,
	onChange,
	fields,
	disabled,
	labels,
	depth,
	remaining,
}: Props & { depth: number; remaining: number }) {
	const condition = (): CustomerCriteriaValue => ({
		kind: "condition",
		field: fields[0]?.value ?? "country",
		operator: "is_null",
	});
	if (value.kind === "condition")
		return (
			<div>
				<Select
					disabled={disabled}
					value={value.field}
					onValueChange={(field) => onChange({ ...value, field })}
				>
					<SelectTrigger>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{fields.map((field) => (
							<SelectItem key={field.value} value={field.value}>
								{field.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Select
					disabled={disabled}
					value={value.operator}
					onValueChange={(operator) =>
						onChange({
							...value,
							operator: operator === "is_null" ? "is_null" : "not_null",
						})
					}
				>
					<SelectTrigger>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="is_null">{labels.empty}</SelectItem>
						<SelectItem value="not_null">{labels.present}</SelectItem>
					</SelectContent>
				</Select>
			</div>
		);
	return (
		<fieldset disabled={disabled}>
			<Select
				disabled={disabled}
				value={value.conjunction}
				onValueChange={(conjunction) =>
					onChange({
						...value,
						conjunction: conjunction === "and" ? "and" : "or",
					})
				}
			>
				<SelectTrigger>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="and">{labels.and}</SelectItem>
					<SelectItem value="or">{labels.or}</SelectItem>
				</SelectContent>
			</Select>
			{value.children.map((child, index) => (
				<div key={`${index}:${child.kind}`}>
					<Node
						value={child}
						onChange={(next) =>
							onChange({
								...value,
								children: value.children.map((entry, position) =>
									position === index ? next : entry,
								),
							})
						}
						fields={fields}
						disabled={disabled}
						labels={labels}
						depth={depth + 1}
						remaining={remaining}
					/>
					<Button
						type="button"
						variant="ghost"
						disabled={disabled || value.children.length === 1}
						onClick={() =>
							onChange({
								...value,
								children: value.children.filter(
									(_, position) => position !== index,
								),
							})
						}
					>
						{labels.remove}
					</Button>
				</div>
			))}
			<Button
				type="button"
				variant="outline"
				disabled={
					disabled || depth >= 8 || remaining < 1 || value.children.length >= 32
				}
				onClick={() =>
					onChange({ ...value, children: [...value.children, condition()] })
				}
			>
				{labels.condition}
			</Button>
			<Button
				type="button"
				variant="outline"
				disabled={
					disabled || depth >= 7 || remaining < 2 || value.children.length >= 32
				}
				onClick={() =>
					onChange({
						...value,
						children: [
							...value.children,
							{ kind: "group", conjunction: "and", children: [condition()] },
						],
					})
				}
			>
				{labels.group}
			</Button>
		</fieldset>
	);
}
