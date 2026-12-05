"use client";

import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useId, useState } from "react";
import { customerAnnualPurchaseOptions } from "@/lib/customer-annual-purchase";
import { customerPurchaseIntentOptions } from "@/lib/customer-purchase-intent";
import type { RouterInputs } from "@/lib/trpc/types";

export type FollowTaskTarget =
	RouterInputs["customerSettings"]["saveFollowTaskRule"]["target"];
type Condition = Extract<
	FollowTaskTarget,
	{ mode: "AND" }
>["conditions"][number];

const customerTypeOptions = [
	{ value: "LEAD", label: "线索" },
	{ value: "BUYER", label: "买家" },
	{ value: "DISTRIBUTOR", label: "经销商" },
	{ value: "AGENT", label: "代理商" },
	{ value: "CUSTOMER", label: "客户" },
];

function Choice({
	id,
	value,
	disabled,
	options,
	change,
}: {
	id: string;
	value: string;
	disabled: boolean;
	options: { value: string; label: string }[];
	change: (value: string) => void;
}) {
	return (
		<Select value={value} disabled={disabled} onValueChange={change}>
			<SelectTrigger id={id}>
				<SelectValue />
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
	);
}

export function CustomerFollowTaskTargetEditor({
	target,
	change,
	stages,
	businessTypes = [],
	sources,
	disabled,
}: {
	target: FollowTaskTarget;
	change: (target: FollowTaskTarget) => void;
	stages: { id: string; name: string }[];
	businessTypes?: { id: string; name: string }[];
	sources?: { configured: boolean; rows: { name: string }[] };
	disabled: boolean;
}) {
	const id = useId();
	const conditions = target.mode === "ALL" ? [] : target.conditions;
	const [keys, setKeys] = useState(() =>
		conditions.map(() => crypto.randomUUID()),
	);
	const [valueKeys, setValueKeys] = useState<Record<string, string[]>>(() =>
		Object.fromEntries(
			conditions.map((condition, at) => [
				keys[at],
				(condition.values ?? [""]).map(() => crypto.randomUUID()),
			]),
		),
	);
	const replace = (next: Condition[]) => {
		if (target.mode === "ALL") return;
		change(
			target.mode === "CUSTOM"
				? { mode: "CUSTOM", conditions: next, expression: target.expression }
				: { mode: target.mode, conditions: next },
		);
	};
	const update = (index: number, condition: Condition) =>
		replace(
			conditions.map((existing, at) => (at === index ? condition : existing)),
		);
	const stageChoices = [
		{ value: "__none", label: "未设置阶段" },
		...stages.map((stage) => ({ value: stage.id, label: stage.name })),
	];
	const sourceChoice = (
		inputId: string,
		value: string | null,
		onChange: (value: string | null) => void,
	) => (
		<Choice
			id={inputId}
			disabled={disabled}
			value={value ? JSON.stringify(value) : "__none"}
			options={[
				{ value: "__none", label: "未指定来源" },
				...(value && !sources?.rows.some((source) => source.name === value)
					? [{ value: JSON.stringify(value), label: `${value}（历史来源）` }]
					: []),
				...(sources?.rows ?? []).map((source) => ({
					value: JSON.stringify(source.name),
					label: source.name,
				})),
			]}
			change={(selected) => {
				if (selected === "__none") onChange(null);
				else {
					const source = sources?.rows.find(
						(row) => JSON.stringify(row.name) === selected,
					);
					if (source) onChange(source.name);
				}
			}}
		/>
	);
	const businessTypeChoice = (
		inputId: string,
		value: string | null,
		onChange: (value: string | null) => void,
	) => (
		<Choice
			id={inputId}
			disabled={disabled}
			value={value ?? "__none"}
			options={[
				{ value: "__none", label: "未设置类型" },
				...businessTypes.map((type) => ({ value: type.id, label: type.name })),
				...(value && !businessTypes.some((type) => type.id === value)
					? [{ value, label: "类型已删除，请重新选择" }]
					: []),
			]}
			change={(selected) => onChange(selected === "__none" ? null : selected)}
		/>
	);
	return (
		<FieldGroup>
			<Field>
				<FieldLabel htmlFor={`${id}-mode`}>客户匹配方式</FieldLabel>
				<Choice
					id={`${id}-mode`}
					value={target.mode}
					disabled={disabled}
					options={[
						{ value: "ALL", label: "全部客户" },
						{ value: "AND", label: "满足全部条件" },
						{ value: "OR", label: "满足任一条件" },
						{ value: "CUSTOM", label: "自定义条件表达式" },
					]}
					change={(mode) => {
						if (mode === "ALL") {
							setKeys([]);
							change({ mode });
						} else if (mode === "AND" || mode === "OR" || mode === "CUSTOM") {
							const next = conditions.length
								? conditions
								: [
										{
											field: "customerStageId" as const,
											operator: "eq" as const,
											value: null,
										},
									];
							if (!conditions.length)
								setKeys(next.map(() => crypto.randomUUID()));
							change(
								mode === "CUSTOM"
									? {
											mode,
											conditions: next,
											expression:
												target.mode === "CUSTOM" ? target.expression : "1",
										}
									: { mode, conditions: next },
							);
						}
					}}
				/>
			</Field>
			{conditions.map((condition, index) => (
				<FieldGroup key={keys[index]}>
					<Field>
						<FieldLabel htmlFor={`${id}-${index}-field`}>
							条件 {index + 1}
						</FieldLabel>
						<Choice
							id={`${id}-${index}-field`}
							value={condition.field}
							disabled={disabled}
							options={[
								{ value: "customerStageId", label: "客户阶段" },
								{ value: "customerLevel", label: "客户级别" },
								{ value: "website", label: "网站" },
								{ value: "country", label: "国家/地区" },
								{ value: "leadSource", label: "客户来源" },
								{ value: "businessTypeId", label: "客户类型" },
								{ value: "customerType", label: "系统客户分类" },
								{ value: "purchaseIntent", label: "采购意向" },
								{ value: "annualPurchaseBand", label: "年采购额" },
								{ value: "customerStarRating", label: "客户星级" },
							]}
							change={(field) => {
								if (
									field === "customerStageId" ||
									field === "customerLevel" ||
									field === "website" ||
									field === "country" ||
									field === "leadSource" ||
									field === "customerType" ||
									field === "businessTypeId" ||
									field === "purchaseIntent" ||
									field === "annualPurchaseBand" ||
									field === "customerStarRating"
								)
									update(index, {
										...condition,
										field,
										value: field === "customerType" ? "LEAD" : null,
										values: undefined,
										operator:
											field === "customerType" ||
											condition.operator === "contains" ||
											condition.operator === "not_contains" ||
											condition.operator === "in" ||
											condition.operator === "not_in" ||
											["gt", "gte", "lt", "lte"].includes(condition.operator)
												? "eq"
												: condition.operator,
									});
							}}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-${index}-operator`}>
							匹配关系
						</FieldLabel>
						<Choice
							id={`${id}-${index}-operator`}
							value={condition.operator}
							disabled={disabled}
							options={[
								{ value: "eq", label: "等于" },
								{ value: "ne", label: "不等于" },
								...(condition.field === "customerStarRating"
									? [
											{ value: "gt", label: "大于" },
											{ value: "gte", label: "大于等于" },
											{ value: "lt", label: "小于" },
											{ value: "lte", label: "小于等于" },
										]
									: []),
								...(condition.field === "website"
									? [
											{ value: "contains", label: "包含" },
											{ value: "not_contains", label: "不包含" },
										]
									: []),
								{ value: "is_empty", label: "为空" },
								...(condition.field === "country" ||
								condition.field === "leadSource" ||
								condition.field === "purchaseIntent" ||
								condition.field === "annualPurchaseBand" ||
								condition.field === "customerType" ||
								condition.field === "businessTypeId"
									? [
											{ value: "in", label: "属于" },
											{ value: "not_in", label: "不属于" },
										]
									: []),
								{ value: "is_not_empty", label: "不为空" },
							]}
							change={(operator) => {
								if (
									operator === "eq" ||
									operator === "ne" ||
									operator === "contains" ||
									operator === "not_contains" ||
									operator === "gt" ||
									operator === "gte" ||
									operator === "lt" ||
									operator === "lte"
								)
									update(index, {
										...condition,
										operator,
										values: undefined,
										value:
											condition.field === "customerType"
												? (condition.value ?? "LEAD")
												: condition.value,
									});
								else if (operator === "is_empty" || operator === "is_not_empty")
									update(index, {
										...condition,
										operator,
										value: null,
										values: undefined,
									});
								else if (operator === "in" || operator === "not_in")
									update(index, {
										...condition,
										operator,
										value: null,
										values: condition.values ?? [condition.value ?? ""],
									});
							}}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-${index}-value`}>匹配值</FieldLabel>
						{condition.operator === "is_empty" ||
						condition.operator === "is_not_empty" ? (
							<p>无需匹配值</p>
						) : condition.operator === "in" ||
							condition.operator === "not_in" ? (
							<FieldGroup>
								{(condition.values ?? [""]).map((value, at) => (
									<Field
										key={valueKeys[keys[index] ?? id]?.[at] ?? keys[index]}
									>
										<FieldLabel htmlFor={`${id}-${index}-value-${at}`}>
											匹配值 {at + 1}
										</FieldLabel>
										{condition.field === "purchaseIntent" ||
										condition.field === "annualPurchaseBand" ||
										condition.field === "customerType" ? (
											<Choice
												id={`${id}-${index}-value-${at}`}
												disabled={disabled}
												value={value || "__none"}
												options={[
													{ value: "__none", label: "请选择" },
													...(condition.field === "purchaseIntent"
														? customerPurchaseIntentOptions("zh")
														: condition.field === "customerType"
															? customerTypeOptions
															: customerAnnualPurchaseOptions("zh")),
												]}
												change={(next) =>
													update(index, {
														...condition,
														values: (condition.values ?? [""]).map(
															(item, position) =>
																position === at
																	? next === "__none"
																		? ""
																		: next
																	: item,
														),
													})
												}
											/>
										) : condition.field === "businessTypeId" ? (
											businessTypeChoice(
												`${id}-${index}-value-${at}`,
												value || null,
												(next) =>
													update(index, {
														...condition,
														values: (condition.values ?? [""]).map(
															(item, position) =>
																position === at ? (next ?? "") : item,
														),
													}),
											)
										) : condition.field === "leadSource" &&
											sources?.configured ? (
											sourceChoice(
												`${id}-${index}-value-${at}`,
												value || null,
												(next) =>
													update(index, {
														...condition,
														values: (condition.values ?? [""]).map(
															(item, position) =>
																position === at ? (next ?? "") : item,
														),
													}),
											)
										) : (
											<Input
												id={`${id}-${index}-value-${at}`}
												value={value}
												disabled={disabled}
												maxLength={100}
												onChange={(event) =>
													update(index, {
														...condition,
														values: (condition.values ?? [""]).map(
															(item, position) =>
																position === at ? event.target.value : item,
														),
													})
												}
											/>
										)}
										<Button
											type="button"
											variant="outline"
											disabled={
												disabled || (condition.values?.length ?? 1) <= 1
											}
											onClick={() => {
												setValueKeys((current) => ({
													...current,
													[keys[index] ?? id]:
														current[keys[index] ?? id]?.filter(
															(_, position) => position !== at,
														) ?? [],
												}));
												update(index, {
													...condition,
													values: condition.values?.filter(
														(_, position) => position !== at,
													),
												});
											}}
										>
											移除匹配值 {at + 1}
										</Button>
									</Field>
								))}
								<Button
									type="button"
									variant="outline"
									disabled={disabled || (condition.values?.length ?? 1) >= 100}
									onClick={() => {
										setValueKeys((current) => ({
											...current,
											[keys[index] ?? id]: [
												...(current[keys[index] ?? id]?.slice(
													0,
													condition.values?.length ?? 1,
												) ?? [crypto.randomUUID()]),
												crypto.randomUUID(),
											],
										}));
										update(index, {
											...condition,
											values: [...(condition.values ?? [""]), ""],
										});
									}}
								>
									添加匹配值
								</Button>
							</FieldGroup>
						) : condition.field === "customerStarRating" ? (
							<Choice
								id={`${id}-${index}-value`}
								disabled={disabled}
								value={condition.value ?? "__none"}
								options={[
									{ value: "__none", label: "未设置" },
									...[1, 2, 3, 4, 5].map((rating) => ({
										value: String(rating),
										label: `${rating} 星`,
									})),
								]}
								change={(value) =>
									update(index, {
										...condition,
										value: value === "__none" ? null : value,
									})
								}
							/>
						) : condition.field === "purchaseIntent" ||
							condition.field === "annualPurchaseBand" ? (
							<Choice
								id={`${id}-${index}-value`}
								disabled={disabled}
								value={condition.value ?? "__none"}
								options={[
									{ value: "__none", label: "未设置" },
									...(condition.field === "purchaseIntent"
										? customerPurchaseIntentOptions("zh")
										: customerAnnualPurchaseOptions("zh")),
								]}
								change={(value) =>
									update(index, {
										...condition,
										value: value === "__none" ? null : value,
									})
								}
							/>
						) : condition.field === "businessTypeId" ? (
							businessTypeChoice(
								`${id}-${index}-value`,
								condition.value,
								(value) => update(index, { ...condition, value }),
							)
						) : condition.field === "customerType" ? (
							<Choice
								id={`${id}-${index}-value`}
								disabled={disabled}
								value={condition.value ?? "LEAD"}
								options={customerTypeOptions}
								change={(value) => update(index, { ...condition, value })}
							/>
						) : condition.field === "customerStageId" ? (
							<Choice
								id={`${id}-${index}-value`}
								value={condition.value ?? "__none"}
								disabled={disabled}
								options={
									condition.value &&
									!stages.some((stage) => stage.id === condition.value)
										? [
												...stageChoices,
												{
													value: condition.value,
													label: "阶段已删除，请重新选择",
												},
											]
										: stageChoices
								}
								change={(value) =>
									update(index, {
										...condition,
										value: value === "__none" ? null : value,
									})
								}
							/>
						) : condition.field === "leadSource" && sources?.configured ? (
							sourceChoice(`${id}-${index}-value`, condition.value, (value) =>
								update(index, { ...condition, value }),
							)
						) : (
							<Input
								id={`${id}-${index}-value`}
								value={condition.value ?? ""}
								maxLength={100}
								disabled={disabled}
								placeholder="留空表示未设置"
								onChange={(event) =>
									update(index, {
										...condition,
										value: event.target.value.trim() || null,
									})
								}
							/>
						)}
					</Field>
					<Button
						type="button"
						variant="outline"
						disabled={disabled || conditions.length <= 1}
						onClick={() => {
							setKeys((current) => current.filter((_, at) => at !== index));
							replace(conditions.filter((_, at) => at !== index));
						}}
					>
						删除条件 {index + 1}
					</Button>
				</FieldGroup>
			))}
			{target.mode !== "ALL" && (
				<Button
					type="button"
					variant="outline"
					disabled={disabled || conditions.length >= 128}
					onClick={() => {
						setKeys((current) => [...current, crypto.randomUUID()]);
						replace([
							...conditions,
							{ field: "customerStageId", operator: "eq", value: null },
						]);
					}}
				>
					添加条件
				</Button>
			)}
			{target.mode === "CUSTOM" && (
				<Field>
					<FieldLabel htmlFor={`${id}-expression`}>条件表达式</FieldLabel>
					<Input
						id={`${id}-expression`}
						value={target.expression}
						maxLength={2000}
						disabled={disabled}
						placeholder="例如：1 AND (2 OR 3)"
						onChange={(event) =>
							change({ ...target, expression: event.target.value })
						}
					/>
					<p>使用条件编号、AND、OR 和括号组合条件；删除条件后请检查编号。</p>
				</Field>
			)}
		</FieldGroup>
	);
}
