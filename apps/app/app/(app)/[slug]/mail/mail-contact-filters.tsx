"use client";

import { CUSTOMER_ANNUAL_PURCHASE_BANDS } from "@crm/db/customer-fields";
import { Button } from "@crm/ui/components/button";
import { CustomerProductPicker } from "@crm/ui/components/customer-product-picker";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { FilterMultiSelect } from "@crm/ui/components/filter-multi-select";
import { Input } from "@crm/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@crm/ui/components/radio-group";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import type { inferRouterInputs } from "@trpc/server";
import type { AppRouter } from "api/app-router";
import { type ReactNode, useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export type MailFilters = NonNullable<
	inferRouterInputs<AppRouter>["mailContacts"]["list"]["filters"]
>;

export function ContactFilterSelect({
	label,
	value,
	onChange,
	options,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	options: { value: string; label: string }[];
}) {
	const id = useId();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Select value={value} onValueChange={onChange}>
				<SelectTrigger id={id} aria-label={label}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</Field>
	);
}

export function MailContactFilters({
	value,
	onChange,
	search,
}: {
	value: MailFilters;
	onChange: (value: MailFilters) => void;
	search: ReactNode;
}) {
	const trpc = useTRPC();
	const radioId = useId();
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const options = useQuery(trpc.mailContacts.options.queryOptions());
	const [more, setMore] = useState(false);
	const [custom, setCustom] = useState(false);
	const products = useQuery({
		...trpc.companies.mainProductCatalog.queryOptions(),
		enabled: more,
	});
	const set = <K extends keyof MailFilters>(key: K, next: MailFilters[K]) =>
		onChange({ ...value, [key]: next });
	const choices = (rows: { id: string; name: string }[] | undefined) =>
		(rows ?? []).map((row) => ({ value: row.id, label: row.name }));
	const tri = [
		{ value: "all", label: text("不限", "Any") },
		{ value: "yes", label: text("是", "Yes") },
		{ value: "no", label: text("否", "No") },
	];
	const radio = (key: "following" | "duplicate" | "primary", label: string) => (
		<Field>
			<FieldLabel>{label}</FieldLabel>
			<RadioGroup
				aria-label={label}
				value={value[key] ?? "all"}
				onValueChange={(next) => set(key, next as MailFilters[typeof key])}
			>
				{tri.map((option) => (
					<label
						key={option.value}
						htmlFor={`${radioId}-${key}-${option.value}`}
						data-slot="mail-contact-radio-option"
					>
						<RadioGroupItem
							id={`${radioId}-${key}-${option.value}`}
							value={option.value}
						/>
						{key === "following" && option.value !== "all"
							? option.value === "yes"
								? text("已关注", "Followed")
								: text("未关注", "Not followed")
							: option.label}
					</label>
				))}
			</RadioGroup>
		</Field>
	);
	const multi = (
		key:
			| "stages"
			| "tags"
			| "groups"
			| "countries"
			| "businessTypes"
			| "owners"
			| "sourceDetails"
			| "sources",
		label: string,
		items: { value: string; label: string }[],
	) => (
		<Field key={key}>
			<FieldLabel>{label}</FieldLabel>
			<FilterMultiSelect
				value={value[key] ?? []}
				options={items}
				onChange={(next) => set(key, next as MailFilters[typeof key])}
				maximum={50}
				selectedLabels={key === "sourceDetails"}
				labels={{
					placeholder: label,
					search: text("搜索", "Search"),
					empty: text("没有匹配选项", "No matching options"),
					selected: text("已选", "Selected"),
					clear: text("清空", "Clear"),
					done: text("完成", "Done"),
				}}
			/>
		</Field>
	);
	const select = (
		key:
			| "following"
			| "duplicate"
			| "primary"
			| "poolSoon"
			| "followCount"
			| "purchaseIntent"
			| "annualPurchaseBand",
		label: string,
		items = tri,
	) => (
		<ContactFilterSelect
			key={key}
			label={label}
			value={value[key] ?? "all"}
			options={items}
			onChange={(next) => set(key, next as MailFilters[typeof key])}
		/>
	);
	const days = (
		key: "contactDays" | "sentDays",
		mode: "contacted" | "sent",
		label: string,
	) => (
		<Field>
			<FieldLabel>{label}</FieldLabel>
			<div data-slot="mail-contact-range">
				<Input
					aria-label={label + text("天数", " days")}
					type="number"
					min={1}
					max={36500}
					value={value[key] ?? ""}
					onChange={(e) =>
						set(key, e.target.value ? Number(e.target.value) : undefined)
					}
				/>
				<span>{text("天内", "days")}</span>
				<Select
					value={value[mode] ? "yes" : "no"}
					onValueChange={(v) => set(mode, v === "yes")}
				>
					<SelectTrigger aria-label={label}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="no">
							{text(
								mode === "sent" ? "未发过邮件" : "未联系",
								mode === "sent" ? "Not sent" : "Not contacted",
							)}
						</SelectItem>
						<SelectItem value="yes">
							{text(
								mode === "sent" ? "已发过邮件" : "已联系",
								mode === "sent" ? "Sent" : "Contacted",
							)}
						</SelectItem>
					</SelectContent>
				</Select>
			</div>
		</Field>
	);
	const dates = (
		from: "followFrom" | "scheduleFrom" | "createdFrom",
		to: "followTo" | "scheduleTo" | "createdTo",
		label: string,
	) => (
		<Field>
			<FieldLabel>{label}</FieldLabel>
			<div data-slot="mail-contact-range">
				<Input
					type="date"
					aria-label={label + text("开始日期", " start")}
					value={value[from] ?? ""}
					onChange={(e) => set(from, e.target.value || undefined)}
				/>
				<span>~</span>
				<Input
					type="date"
					aria-label={label + text("结束日期", " end")}
					value={value[to] ?? ""}
					onChange={(e) => set(to, e.target.value || undefined)}
				/>
			</div>
		</Field>
	);
	const content: ReactNode = (
		<>
			<Field>
				<FieldLabel>{text("关键字", "Keyword")}</FieldLabel>
				{search}
			</Field>
			{days("contactDays", "contacted", text("联系情况", "Contact activity"))}
			{days("sentDays", "sent", text("发邮件情况", "Sent mail"))}
			{multi(
				"stages",
				text("客户阶段", "Customer stage"),
				choices(options.data?.stages),
			)}
			<Field>
				<FieldLabel>{text("客户标签", "Customer tags")}</FieldLabel>
				<div data-slot="mail-contact-range">
					<Select
						value={value.tagMode ?? "any"}
						onValueChange={(v) => set("tagMode", v as MailFilters["tagMode"])}
					>
						<SelectTrigger aria-label={text("标签匹配方式", "Tag matching")}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="any">{text("包含任一", "Any tag")}</SelectItem>
							<SelectItem value="all">
								{text("包含全部", "All tags")}
							</SelectItem>
							<SelectItem value="none">{text("不包含", "No tags")}</SelectItem>
						</SelectContent>
					</Select>
					<FilterMultiSelect
						value={value.tags ?? []}
						options={choices(options.data?.tags)}
						onChange={(v) => set("tags", v)}
						labels={{
							placeholder: text("全部标签", "All tags"),
							search: text("搜索标签", "Search tags"),
							empty: text("没有标签", "No tags"),
							selected: text("已选", "Selected"),
							clear: text("清空", "Clear"),
							done: text("完成", "Done"),
						}}
					/>
				</div>
			</Field>
			{multi(
				"groups",
				text("客户分组", "Customer group"),
				choices(options.data?.groups),
			)}
			<Field>
				<FieldLabel>{text("星级", "Rating")}</FieldLabel>
				<FilterMultiSelect
					value={(value.ratings ?? []).map(String)}
					options={[1, 2, 3, 4, 5].map((n) => ({
						value: String(n),
						label: "★".repeat(n),
					}))}
					onChange={(v) => set("ratings", v.map(Number))}
					labels={{
						placeholder: text("星级", "Rating"),
						search: text("搜索星级", "Search rating"),
						empty: text("没有匹配选项", "No matching options"),
						selected: text("已选", "Selected"),
						clear: text("清空", "Clear"),
						done: text("完成", "Done"),
					}}
				/>
			</Field>
			{multi(
				"countries",
				text("国家/地区", "Country / region"),
				(options.data?.countries ?? []).map((name) => ({
					value: name,
					label: name,
				})),
			)}
			{radio("following", text("是否关注", "Followed"))}
			{radio("duplicate", text("是否疑似重复", "Possible duplicates"))}
			{radio("primary", text("主要联系人", "Primary contact"))}
			{select(
				"poolSoon",
				text("即将移入公海的客户", "Moving to pool within 7 days"),
			)}
			{more ? (
				<>
					{multi(
						"businessTypes",
						text("客户类型", "Customer type"),
						choices(options.data?.businessTypes),
					)}
					<ContactFilterSelect
						label={text("客户来源", "Customer source")}
						value={value.leadSource || "all"}
						onChange={(v) => set("leadSource", v === "all" ? "" : v)}
						options={[
							{ value: "all", label: text("不限", "Any") },
							...(options.data?.sources ?? []).map((v) => ({
								value: v,
								label: v,
							})),
						]}
					/>
					{multi(
						"sourceDetails",
						text("来源详情", "Source details"),
						(options.data?.sourceDetails ?? []).map((row) => ({
							value: row.id,
							label:
								row.name +
								(row.inactive ? text("(已失效)", " (Inactive)") : ""),
						})),
					)}
					{multi(
						"owners",
						text("跟进人", "Following members"),
						choices(options.data?.owners),
					)}
					{dates(
						"followFrom",
						"followTo",
						text("最近跟进时间", "Last activity"),
					)}
					{dates(
						"scheduleFrom",
						"scheduleTo",
						text("下次日程时间", "Upcoming schedule"),
					)}
					{select("followCount", text("跟进情况", "Follower count"), [
						{ value: "all", label: text("不限", "Any") },
						{ value: "one", label: text("一人跟进", "One member") },
						{ value: "multiple", label: text("两个及以上", "Two or more") },
					])}
					{dates("createdFrom", "createdTo", text("创建时间", "Created at"))}
					{multi("sources", text("创建方式", "Creation method"), [
						{ value: "MANUAL", label: text("手动创建", "Manual") },
						{ value: "EMAIL", label: text("邮件", "Email") },
						{ value: "IMPORT", label: text("导入", "Import") },
						{ value: "CALENDAR", label: text("日历", "Calendar") },
					])}
					{select("purchaseIntent", text("采购意向", "Purchase intent"), [
						{ value: "all", label: text("不限", "Any") },
						...(
							[
								["UNKNOWN", "未知", "Unknown"],
								["LOW", "低", "Low"],
								["MEDIUM", "中", "Medium"],
								["HIGH", "高", "High"],
							] as const
						).map(([v, z, e]) => ({ value: v, label: text(z, e) })),
					])}
					{select("annualPurchaseBand", text("年采购额", "Annual purchasing"), [
						{ value: "all", label: text("不限", "Any") },
						...CUSTOMER_ANNUAL_PURCHASE_BANDS.map((v) => ({
							value: v,
							label:
								v === "NONE"
									? text("无", "None")
									: v
											.replace("USD_", "US$ ")
											.replaceAll("_TO_", " – ")
											.replace("OVER_", "> "),
						})),
					])}
					<Field>
						<FieldLabel>{text("主营产品", "Main products")}</FieldLabel>
						<CustomerProductPicker
							options={products.data?.nodes ?? []}
							values={value.products ?? []}
							onChange={(v) => set("products", v)}
							labels={{
								placeholder: text("选择产品", "Select products"),
								search: text("搜索产品", "Search products"),
								menu: text("产品分类", "Product categories"),
								empty: text("没有匹配产品", "No matching products"),
								clear: text("清空", "Clear"),
								expand: (label) => label,
								remove: (label) => text("移除 ", "Remove ") + label,
							}}
						/>
					</Field>
				</>
			) : null}
		</>
	);
	return (
		<>
			{options.isError ? (
				<p role="alert">
					{text("筛选选项加载失败", "Could not load filter options")}{" "}
					<Button
						type="button"
						variant="link"
						onClick={() => void options.refetch()}
					>
						{text("重试", "Retry")}
					</Button>
				</p>
			) : null}
			<div data-slot="mail-contact-filter-grid">{content}</div>
			{custom ? (
				<div data-slot="mail-contact-custom-fields">
					{options.data?.fields.length ? (
						options.data.fields.map((field) => (
							<Field key={field.id}>
								<FieldLabel htmlFor={`mail-custom-${field.id}`}>
									{field.name}
								</FieldLabel>
								<Input
									id={`mail-custom-${field.id}`}
									aria-label={field.name}
									type={
										field.type === "NUMBER"
											? "number"
											: field.type === "DATE"
												? "date"
												: "text"
									}
									placeholder={text("等于", "Equals")}
									value={
										value.custom?.find((v) => v.id === field.id)?.value ?? ""
									}
									onChange={(e) =>
										set("custom", [
											...(value.custom ?? []).filter((v) => v.id !== field.id),
											...(e.target.value
												? [{ id: field.id, value: e.target.value }]
												: []),
										])
									}
								/>
							</Field>
						))
					) : (
						<p>{text("尚未配置自定义字段", "No custom fields configured")}</p>
					)}
				</div>
			) : null}
			<div data-slot="mail-contact-filter-expand">
				<Button type="button" variant="link" onClick={() => setMore(!more)}>
					{more
						? text("收起", "Collapse")
						: text("更多筛选条件", "More filters")}
				</Button>
				<Button type="button" variant="link" onClick={() => setCustom(!custom)}>
					{text("选取自定义字段", "Custom fields")}
				</Button>
			</div>
		</>
	);
}
