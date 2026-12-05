"use client";

import { customerCountryOptions } from "@crm/db/customer-country-regions";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { DateRangePicker } from "@crm/ui/components/date-range-picker";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { FilterMultiSelect } from "@crm/ui/components/filter-multi-select";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SettingsActionBar } from "@crm/ui/components/settings-page";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import {
	customerAnnualPurchaseOptions,
	isCustomerAnnualPurchaseBand,
} from "@/lib/customer-annual-purchase";
import {
	customerPurchaseIntentOptions,
	isCustomerPurchaseIntent,
} from "@/lib/customer-purchase-intent";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useCustomerFields } from "@/lib/use-customer-fields";
import { CustomerExportTasks } from "./customer-export-tasks";
import { CustomerFilteredExport } from "./customer-filtered-export";
import { CustomerMainProductPicker } from "./customer-main-product-picker";

type Filters = RouterInputs["customerExportJobs"]["previewFiltered"]["filters"];
const initial: Filters = {
	q: "",
	country: "all",
	scope: "all",
	segment: "all",
	keywordMode: "words",
};

const contactPeriods = [
	["last7days", 7],
	["last14days", 14],
	["last30days", 30],
	["last90days", 90],
] as const;

function localDateRange(from: string, through: string) {
	const end = through ? new Date(`${through}T00:00:00`) : null;
	if (end) end.setDate(end.getDate() + 1);
	return from || end
		? {
				...(from ? { from: new Date(`${from}T00:00:00`).toISOString() } : {}),
				...(end ? { before: end.toISOString() } : {}),
			}
		: undefined;
}

export function CustomerExportWorkspace() {
	const { language } = useLanguage();
	const zh = language !== "en";
	const trpc = useTRPC();
	const access = useAccess();
	const fields = useCustomerFields();
	const id = useId();
	const [draft, setDraft] = useState<Filters>(initial);
	const [applied, setApplied] = useState<Filters>(initial);
	const [pending, setPending] = useState(false);
	const [tagMode, setTagMode] = useState<"any" | "all" | "not_all">("any");
	const [createdFrom, setCreatedFrom] = useState("");
	const [createdThrough, setCreatedThrough] = useState("");
	const [updatedFrom, setUpdatedFrom] = useState("");
	const [updatedThrough, setUpdatedThrough] = useState("");
	const allowed =
		!access.pending &&
		access.can("company", "read") &&
		access.can("company", "export");
	const segments = useQuery({
		...trpc.companies.segments.queryOptions(),
		enabled: allowed,
	});
	const tags = useQuery({
		...trpc.customerSettings.tagOptions.queryOptions(),
		enabled: allowed,
	});
	const owners = useQuery({
		...trpc.users.list.queryOptions(),
		enabled: allowed,
	});
	const groups = useQuery({
		...trpc.customerSettings.groupOptions.queryOptions(),
		enabled: allowed,
	});
	const stages = useQuery({
		...trpc.customerSettings.stageOptions.queryOptions(),
		enabled: allowed,
	});
	const businessTypes = useQuery({
		...trpc.customerSettings.businessTypeOptions.queryOptions(),
		enabled: allowed,
	});
	const sources = useQuery({
		...trpc.customerSettings.sourceOptions.queryOptions({ target: "CUSTOMER" }),
		enabled: allowed,
	});
	const configuredFilters = [
		{
			field: "businessType" as const,
			label: zh ? localizeUiText(language, "客户类型") : "Customer type",
			rows: businessTypes.data ?? [],
			ready: businessTypes.isSuccess,
			error: businessTypes.error,
			unassigned: true,
		},
		{
			field: "group" as const,
			label: zh ? localizeUiText(language, "客户分组") : "Customer group",
			rows: groups.data ?? [],
			ready: groups.isSuccess,
			error: groups.error,
			unassigned: true,
		},
		{
			field: "customerStage" as const,
			label: zh ? localizeUiText(language, "客户阶段") : "Customer stage",
			rows: stages.data ?? [],
			ready: stages.isSuccess,
			error: stages.error,
			unassigned: true,
		},
		{
			field: "leadSource" as const,
			label: zh ? localizeUiText(language, "客户来源") : "Customer source",
			rows: (sources.data?.rows ?? []).map((row) => ({ ...row, id: row.name })),
			ready: sources.isSuccess,
			error: sources.error,
			unassigned: false,
		},
	];
	return (
		<>
			<section className="flex min-w-0 flex-col gap-4">
				<SettingsActionBar>
					<h2>
						{zh ? localizeUiText(language, "筛选客户") : "Filter customers"}
					</h2>
				</SettingsActionBar>
				{allowed && (
					<form
						className="grid min-w-0 gap-4"
						onSubmit={(event) => {
							event.preventDefault();
							if (!pending)
								setApplied({
									...draft,
									createdAt: localDateRange(createdFrom, createdThrough),
									updatedAt: localDateRange(updatedFrom, updatedThrough),
								});
						}}
					>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor={`${id}-contact-window`}>
									{zh ? localizeUiText(language, "联系时间") : "Contact period"}
								</FieldLabel>
								<Select
									value={draft.contactWindow ?? "all"}
									disabled={pending}
									onValueChange={(value) => {
										const selected = contactPeriods.find(
											([period]) => period === value,
										);
										setDraft({
											...draft,
											contactWindow: selected?.[0] ?? "all",
										});
									}}
								>
									<SelectTrigger id={`${id}-contact-window`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">
											{zh ? localizeUiText(language, "不限") : "Any"}
										</SelectItem>
										{contactPeriods.map(([period, days]) => (
											<SelectItem key={period} value={period}>
												{zh
													? localizeUiText(language, {
															parts: ["最近 ", " 天联系"],
															values: [days],
														})
													: `Contacted in the last ${days} days`}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-purchase-intents`}>
									{zh
										? localizeUiText(language, "采购意向")
										: "Purchase intent"}
								</FieldLabel>
								<FilterMultiSelect
									id={`${id}-purchase-intents`}
									options={customerPurchaseIntentOptions(language)}
									value={draft.purchaseIntents ?? []}
									maximum={4}
									disabled={pending}
									onChange={(values) =>
										setDraft({
											...draft,
											purchaseIntents: values.filter(isCustomerPurchaseIntent),
										})
									}
									labels={{
										placeholder: zh ? localizeUiText(language, "不限") : "Any",
										search: zh
											? localizeUiText(language, "搜索采购意向")
											: "Search purchase intents",
										empty: zh
											? localizeUiText(language, "没有匹配选项")
											: "No matching options",
										selected: zh
											? localizeUiText(language, "已选")
											: "Selected",
										clear: zh ? localizeUiText(language, "清空") : "Clear",
										done: zh ? localizeUiText(language, "完成") : "Done",
									}}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-purchase-bands`}>
									{zh
										? localizeUiText(language, "年采购额")
										: "Annual purchases"}
								</FieldLabel>
								<FilterMultiSelect
									id={`${id}-purchase-bands`}
									options={customerAnnualPurchaseOptions(language)}
									value={draft.annualPurchaseBands ?? []}
									maximum={12}
									disabled={pending}
									onChange={(values) =>
										setDraft({
											...draft,
											annualPurchaseBands: values.filter(
												isCustomerAnnualPurchaseBand,
											),
										})
									}
									labels={{
										placeholder: zh ? localizeUiText(language, "不限") : "Any",
										search: zh
											? localizeUiText(language, "搜索采购额")
											: "Search annual purchases",
										empty: zh
											? localizeUiText(language, "没有匹配选项")
											: "No matching options",
										selected: zh
											? localizeUiText(language, "已选")
											: "Selected",
										clear: zh ? localizeUiText(language, "清空") : "Clear",
										done: zh ? localizeUiText(language, "完成") : "Done",
									}}
								/>
							</Field>
							<FieldGroup>
								<p>
									{zh
										? localizeUiText(language, "跟进人（可多选，未选择时不限）")
										: "Owners (multiple; unrestricted when none selected)"}
								</p>
								<FilterMultiSelect
									id={`${id}-owners`}
									disabled={pending || !owners.isSuccess}
									options={(owners.data ?? []).map((owner) => ({
										value: owner.id,
										label: owner.name,
									}))}
									value={draft.ownerIds ?? []}
									onChange={(ownerIds) => setDraft({ ...draft, ownerIds })}
									labels={{
										placeholder: zh
											? localizeUiText(language, "选择跟进人")
											: "Select owners",
										search: zh
											? localizeUiText(language, "搜索跟进人")
											: "Search owners",
										empty: zh
											? localizeUiText(language, "没有匹配人员")
											: "No matching owners",
										selected: zh
											? localizeUiText(language, "已选跟进人")
											: "Selected owners",
										clear: zh ? localizeUiText(language, "清空") : "Clear",
										done: zh ? localizeUiText(language, "完成") : "Done",
									}}
								/>
								<Field orientation="horizontal">
									<Checkbox
										id={`${id}-owner-none`}
										disabled={pending || !owners.isSuccess}
										checked={draft.includeUnassignedOwner ?? false}
										onCheckedChange={(checked) =>
											setDraft({
												...draft,
												includeUnassignedOwner: checked === true,
											})
										}
									/>
									<FieldLabel htmlFor={`${id}-owner-none`}>
										{zh
											? localizeUiText(language, "未分配跟进人")
											: "Unassigned owner"}
									</FieldLabel>
								</Field>
								{owners.isError && <p role="alert">{owners.error.message}</p>}
							</FieldGroup>
							{configuredFilters.map((filter) => (
								<Field key={filter.field}>
									<FieldLabel htmlFor={`${id}-${filter.field}`}>
										{filter.label}
									</FieldLabel>
									<Select
										value={draft[filter.field] ?? "all"}
										disabled={pending || !filter.ready}
										onValueChange={(value) =>
											setDraft({ ...draft, [filter.field]: value })
										}
									>
										<SelectTrigger id={`${id}-${filter.field}`}>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="all">
												{zh ? localizeUiText(language, "不限") : "Any"}
											</SelectItem>
											{filter.unassigned && (
												<SelectItem value="unassigned">
													{zh
														? localizeUiText(language, "未分配")
														: "Unassigned"}
												</SelectItem>
											)}
											{filter.rows
												.filter(
													(row) => row.id !== "all" && row.id !== "unassigned",
												)
												.map((row) => (
													<SelectItem key={row.id} value={row.id}>
														{row.name}
													</SelectItem>
												))}
										</SelectContent>
									</Select>
									{filter.error && <p role="alert">{filter.error.message}</p>}
								</Field>
							))}
							<Field>
								<FieldLabel htmlFor={`${id}-tag-mode`}>
									{zh
										? localizeUiText(language, "客户标签匹配")
										: "Customer tag matching"}
								</FieldLabel>
								<Select
									value={tagMode}
									disabled={pending}
									onValueChange={(mode) => {
										if (
											mode === "any" ||
											mode === "all" ||
											mode === "not_all"
										) {
											setTagMode(mode);
											if (draft.tagMatch)
												setDraft({
													...draft,
													tagMatch: { ...draft.tagMatch, mode },
												});
										}
									}}
								>
									<SelectTrigger id={`${id}-tag-mode`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="any">
											{zh
												? localizeUiText(language, "包含任一标签")
												: "Any selected tag"}
										</SelectItem>
										<SelectItem value="all">
											{zh
												? localizeUiText(language, "包含全部标签")
												: "All selected tags"}
										</SelectItem>
										<SelectItem value="not_all">
											{zh
												? localizeUiText(language, "不包含全部标签")
												: "Does not contain all selected tags"}
										</SelectItem>
									</SelectContent>
								</Select>
								<FilterMultiSelect
									id={`${id}-tags`}
									disabled={pending || !tags.isSuccess}
									options={(tags.data ?? []).map((tag) => ({
										value: tag.id,
										label: `${tag.name}${tag.scope === "PRIVATE" ? (zh ? localizeUiText(language, "（个人）") : " (Personal)") : ""}`,
									}))}
									value={draft.tagMatch?.ids ?? []}
									onChange={(ids) =>
										setDraft({
											...draft,
											tagMatch: ids.length ? { mode: tagMode, ids } : undefined,
										})
									}
									labels={{
										placeholder: zh
											? localizeUiText(language, "选择客户标签")
											: "Select customer tags",
										search: zh
											? localizeUiText(language, "搜索标签")
											: "Search tags",
										empty: zh
											? localizeUiText(language, "没有匹配标签")
											: "No matching tags",
										selected: zh
											? localizeUiText(language, "已选标签")
											: "Selected tags",
										clear: zh ? localizeUiText(language, "清空") : "Clear",
										done: zh ? localizeUiText(language, "完成") : "Done",
									}}
								/>
								{tags.isError && <p role="alert">{tags.error.message}</p>}
							</Field>
							<FieldGroup>
								<p>
									{zh
										? localizeUiText(language, "星级（未选择时不限）")
										: "Stars (unrestricted when none selected)"}
								</p>
								{[1, 2, 3, 4, 5].map((rating) => (
									<Field key={rating} orientation="horizontal">
										<Checkbox
											id={`${id}-star-${rating}`}
											disabled={pending}
											checked={draft.starRatings?.includes(rating) ?? false}
											onCheckedChange={(checked) =>
												setDraft({
													...draft,
													starRatings:
														checked === true
															? [
																	...(draft.starRatings ?? []).filter(
																		(value) => value !== rating,
																	),
																	rating,
																].sort()
															: (draft.starRatings ?? []).filter(
																	(value) => value !== rating,
																),
												})
											}
										/>
										<FieldLabel htmlFor={`${id}-star-${rating}`}>
											{zh
												? localizeUiText(language, {
														parts: ["", "星"],
														values: [rating],
													})
												: `${rating} stars`}
										</FieldLabel>
									</Field>
								))}
								<Field orientation="horizontal">
									<Checkbox
										id={`${id}-unrated`}
										disabled={pending}
										checked={draft.includeUnrated ?? false}
										onCheckedChange={(checked) =>
											setDraft({ ...draft, includeUnrated: checked === true })
										}
									/>
									<FieldLabel htmlFor={`${id}-unrated`}>
										{zh ? localizeUiText(language, "未评级") : "Unrated"}
									</FieldLabel>
								</Field>
							</FieldGroup>
							<Field>
								<FieldLabel htmlFor={`${id}-created-from`}>
									{zh
										? localizeUiText(
												language,
												"创建日期范围（本地时间，含结束日）",
											)
										: "Created date range (local, inclusive end date)"}
								</FieldLabel>
								<DateRangePicker
									id={`${id}-created-from`}
									from={createdFrom}
									through={createdThrough}
									disabled={pending}
									locale={localeFor(language)}
									placeholder={
										zh
											? localizeUiText(language, "选择创建日期范围")
											: "Select created date range"
									}
									clearLabel={zh ? localizeUiText(language, "清空") : "Clear"}
									doneLabel={zh ? localizeUiText(language, "完成") : "Done"}
									onChange={(range) => {
										setCreatedFrom(range.from);
										setCreatedThrough(range.through);
									}}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-updated-from`}>
									{zh
										? localizeUiText(
												language,
												"资料更新日期范围（本地时间，含结束日）",
											)
										: "Updated date range (local, inclusive end date)"}
								</FieldLabel>
								<DateRangePicker
									id={`${id}-updated-from`}
									from={updatedFrom}
									through={updatedThrough}
									disabled={pending}
									locale={localeFor(language)}
									placeholder={
										zh
											? localizeUiText(language, "选择资料更新日期范围")
											: "Select updated date range"
									}
									clearLabel={zh ? localizeUiText(language, "清空") : "Clear"}
									doneLabel={zh ? localizeUiText(language, "完成") : "Done"}
									onChange={(range) => {
										setUpdatedFrom(range.from);
										setUpdatedThrough(range.through);
									}}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-search`}>
									{zh ? localizeUiText(language, "关键字") : "Keyword"}
								</FieldLabel>
								<Select
									value={draft.keywordMode ?? "words"}
									disabled={pending}
									onValueChange={(value) =>
										setDraft({
											...draft,
											keywordMode: value === "prefix" ? "prefix" : "words",
										})
									}
								>
									<SelectTrigger
										aria-label={
											zh ? localizeUiText(language, "匹配方式") : "Match mode"
										}
									>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="words">
											{zh
												? localizeUiText(language, "分词搜索")
												: "Match words"}
										</SelectItem>
										<SelectItem value="prefix">
											{zh
												? localizeUiText(language, "前缀匹配")
												: "Match prefix"}
										</SelectItem>
									</SelectContent>
								</Select>
								<Input
									id={`${id}-search`}
									placeholder={
										zh
											? localizeUiText(language, "客户名称、编号、联系人或邮箱")
											: "Customer name, number, contact or email"
									}
									value={draft.q ?? ""}
									maxLength={500}
									disabled={pending}
									onChange={(event) =>
										setDraft({ ...draft, q: event.target.value })
									}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-following`}>
									{zh ? localizeUiText(language, "是否关注") : "Followed"}
								</FieldLabel>
								<Select
									value={draft.following ?? "all"}
									disabled={pending}
									onValueChange={(value) =>
										setDraft({
											...draft,
											following: value === "true" ? "true" : "all",
										})
									}
								>
									<SelectTrigger id={`${id}-following`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">
											{zh ? localizeUiText(language, "不限") : "Any"}
										</SelectItem>
										<SelectItem value="true">
											{zh ? localizeUiText(language, "已关注") : "Followed"}
										</SelectItem>
									</SelectContent>
								</Select>
							</Field>
							{fields.can("mainProductCategoryIds") && (
								<Field>
									<FieldLabel htmlFor={`${id}-main-products`}>
										{zh
											? localizeUiText(language, "主营产品")
											: "Main products"}
									</FieldLabel>
									<CustomerMainProductPicker
										id={`${id}-main-products`}
										values={draft.mainProductIds ?? []}
										disabled={pending}
										onChange={(mainProductIds) =>
											setDraft({ ...draft, mainProductIds })
										}
									/>
								</Field>
							)}
							<Field orientation="horizontal">
								<Checkbox
									id={`${id}-pool-soon`}
									checked={draft.view === "poolSoon"}
									disabled={pending}
									onCheckedChange={(checked) =>
										setDraft({
											...draft,
											view: checked === true ? "poolSoon" : undefined,
										})
									}
								/>
								<FieldLabel htmlFor={`${id}-pool-soon`}>
									{zh
										? localizeUiText(language, "即将移入公海的客户")
										: "Customers due to enter the pool"}
								</FieldLabel>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-country`}>
									{zh
										? localizeUiText(language, "国家／地区")
										: "Country / region"}
								</FieldLabel>
								<FilterMultiSelect
									id={`${id}-country`}
									options={customerCountryOptions(
										language === "en" ? "en" : "zh",
									).map((option) => ({
										...option,
										label: localizeUiText(language, option.label),
									}))}
									value={
										draft.country && draft.country !== "all"
											? [draft.country]
											: []
									}
									maximum={1}
									disabled={pending}
									onChange={(values) =>
										setDraft({ ...draft, country: values[0] ?? "all" })
									}
									labels={{
										placeholder: zh ? localizeUiText(language, "不限") : "Any",
										search: zh
											? localizeUiText(language, "搜索国家名称或代码")
											: "Search country name or code",
										empty: zh
											? localizeUiText(language, "没有匹配选项")
											: "No matching options",
										selected: zh
											? localizeUiText(language, "已选")
											: "Selected",
										clear: zh ? localizeUiText(language, "清空") : "Clear",
										done: zh ? localizeUiText(language, "完成") : "Done",
									}}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-scope`}>
									{zh ? localizeUiText(language, "客户范围") : "Customer scope"}
								</FieldLabel>
								<Select
									value={draft.scope ?? "all"}
									disabled={pending}
									onValueChange={(value) => {
										if (
											value === "all" ||
											value === "mine" ||
											value === "followed"
										)
											setDraft({ ...draft, scope: value });
									}}
								>
									<SelectTrigger id={`${id}-scope`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">
											{zh
												? localizeUiText(language, "团队客户")
												: "Team customers"}
										</SelectItem>
										<SelectItem value="mine">
											{zh
												? localizeUiText(language, "我的客户")
												: "My customers"}
										</SelectItem>
										<SelectItem value="followed">
											{zh ? localizeUiText(language, "我的关注") : "My follows"}
										</SelectItem>
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-segment`}>
									{zh ? localizeUiText(language, "客群") : "Segment"}
								</FieldLabel>
								<Select
									value={draft.segment ?? "all"}
									disabled={pending || !segments.isSuccess}
									onValueChange={(segment) => setDraft({ ...draft, segment })}
								>
									<SelectTrigger id={`${id}-segment`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">
											{zh
												? localizeUiText(language, "全部客群")
												: "All segments"}
										</SelectItem>
										{segments.data?.map((segment) => (
											<SelectItem key={segment.id} value={segment.id}>
												{segment.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
						</FieldGroup>
						{segments.isError && <p role="alert">{segments.error.message}</p>}
						<SettingsActionBar
							actions={
								<>
									<Button type="submit" disabled={pending}>
										{zh
											? localizeUiText(language, "应用筛选")
											: "Apply filters"}
									</Button>
									<Button
										type="button"
										variant="outline"
										disabled={pending}
										onClick={() => {
											setDraft(initial);
											setTagMode("any");
											setCreatedFrom("");
											setCreatedThrough("");
											setUpdatedFrom("");
											setUpdatedThrough("");
											setApplied(initial);
										}}
									>
										{zh ? localizeUiText(language, "重置") : "Reset"}
									</Button>
								</>
							}
						/>
					</form>
				)}
			</section>
			<CustomerFilteredExport
				appearance="settings"
				key={`${access.permission?.userId}-${JSON.stringify(applied)}`}
				filters={applied}
				disabled={pending}
				onPendingChange={setPending}
			/>
			<CustomerExportTasks section />
		</>
	);
}
