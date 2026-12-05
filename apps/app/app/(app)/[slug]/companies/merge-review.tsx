"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function MergeReview({
	keepId,
	mergeIds,
	allowed,
	onDone,
	onCancel,
	onBusy,
}: {
	keepId: string;
	mergeIds: string[];
	allowed: boolean;
	onDone: () => Promise<void>;
	onCancel: () => void;
	onBusy: (busy: boolean) => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const englishLabels: Record<string, string> = {
		createdAt: "Recorded date",
		shortName: "Short name",
		mainProductCategoryIds: "Main products",
		businessTypeId: "Business type",
		customerStageId: "Customer stage",
		address: "Address",
		domain: "Domain",
		website: "Website",
		description: "Company description",
		industry: "Industry",
		subIndustry: "Subindustry",
		city: "City",
		stateCode: "State or province",
		country: "Country or region",
		countryCode: "Country code",
		phone: "Phone",
		fax: "Fax",
		email: "Email",
		linkedinUrl: "LinkedIn",
		twitterUrl: "Twitter",
		githubUrl: "GitHub",
		pricingUrl: "Pricing page",
		careersUrl: "Careers page",
		customerLevel: "Customer level",
		leadSource: "Lead source",
		productInterest: "Products of interest",
		targetMarkets: "Target markets",
		language: "Language",
		timezone: "Time zone",
		logoUrl: "Company logo",
		logoDarkUrl: "Company logo for dark mode",
		iconUrl: "Icon",
		iconDarkUrl: "Icon for dark mode",
		iconTone: "Icon tone",
		brandColor: "Brand color",
	};
	const labels: Record<string, string> = {
		createdAt: "录入日期",
		shortName: "客户简称",
		address: "地址",
		mainProductCategoryIds: "主营产品",
		businessTypeId: "业务类型",
		customerStageId: "客户阶段",
		domain: "域名",
		website: "网站",
		description: "公司简介",
		industry: "行业",
		subIndustry: "细分行业",
		city: "城市",
		stateCode: "省州",
		country: "国家地区",
		countryCode: "国家代码",
		phone: "电话",
		fax: "传真",
		email: "邮箱",
		linkedinUrl: "LinkedIn",
		twitterUrl: "Twitter",
		githubUrl: "GitHub",
		pricingUrl: "价格页面",
		careersUrl: "招聘页面",
		customerLevel: "客户等级",
		leadSource: "客户来源",
		productInterest: "意向产品",
		targetMarkets: "目标市场",
		language: "语言",
		timezone: "时区",
		logoUrl: "公司标志",
		logoDarkUrl: "深色公司标志",
		iconUrl: "图标",
		iconDarkUrl: "深色图标",
		iconTone: "图标色调",
		brandColor: "品牌颜色",
	};
	const access = useAccess();
	const previewOptions = trpc.companies.mergeBatchPreview.queryOptions({
		keepId,
		mergeIds,
	});
	const preview = useQuery({
		...previewOptions,
		queryKey: [
			[...previewOptions.queryKey[0], JSON.stringify(access.permission)],
			previewOptions.queryKey[1],
		],
		queryFn: (context) => {
			if (typeof previewOptions.queryFn !== "function")
				throw new Error("Merge preview unavailable");
			return previewOptions.queryFn({
				...context,
				queryKey: previewOptions.queryKey,
			});
		},
		enabled: allowed,
		staleTime: Infinity,
		refetchOnWindowFocus: false,
		refetchOnMount: "always",
	});
	const [choices, setChoices] = useState<Record<string, string>>({});
	const [addToGroup, setAddToGroup] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const outsideGroup =
		preview.data?.following.followers.some(
			(entry) => entry.groupCompatible === false,
		) ?? false;
	const statusLabel = (status: string) =>
		zh
			? ({
					RETAINED: localizeUiText(language, "保留"),
					CARRIED: localizeUiText(language, "加入主客户"),
					INACTIVE: localizeUiText(language, "成员已停用，不再跟进"),
					LEAD_NOT_SUPPORTED: localizeUiText(language, "线索仅保留负责人"),
				}[status] ?? status)
			: ({
					RETAINED: "Retained",
					CARRIED: "Joins the main customer",
					INACTIVE: "Deactivated, no longer following",
					LEAD_NOT_SUPPORTED: "Leads keep only the owner",
				}[status] ?? status);
	const merge = useMutation(trpc.companies.mergeBatch.mutationOptions());
	async function submit() {
		if (!preview.data || preview.isFetching || !allowed || lock.current) return;
		lock.current = true;
		setBusy(true);
		onBusy(true);
		setError(null);
		try {
			await merge.mutateAsync({
				keepId,
				mergeIds,
				expected: preview.data.expected,
				fields: preview.data.fields.map((entry) => ({
					field: entry.field,
					sourceId: choices[entry.field] ?? entry.defaultSourceId,
				})),
				...(preview.data.following.groupCheck
					? { addFollowersToPoolGroup: addToGroup }
					: {}),
			});
			await onDone();
		} catch (failure) {
			setError(
				failure instanceof Error
					? failure.message
					: zh
						? localizeUiText(language, "合并失败，请重新核对")
						: "Merge failed. Review again.",
			);
		} finally {
			lock.current = false;
			setBusy(false);
			onBusy(false);
		}
	}
	if (!allowed)
		return (
			<>
				<p>
					{localizeUiText(
						language,
						"合并权限已变更，请返回重新选择。",
						"Merge permission changed. Go back and select again.",
					)}
				</p>
				<Button variant="outline" disabled={busy} onClick={onCancel}>
					{localizeUiText(language, "返回选择", "Back to selection")}
				</Button>
			</>
		);
	if (preview.isPending || preview.isFetching)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取合并资料…")
					: "Loading merge details…"}
			</p>
		);
	if (preview.isError)
		return (
			<>
				<p>{preview.error.message}</p>
				<Button variant="outline" onClick={onCancel}>
					{zh ? localizeUiText(language, "返回") : "Back"}
				</Button>
			</>
		);
	return (
		<>
			<p>
				{zh ? localizeUiText(language, "主客户：") : "Main customer: "}
				{preview.data.keep.name}
			</p>
			<p>
				{zh ? localizeUiText(language, "合并客户：") : "Merge customer: "}
				{preview.data.companies
					.filter((company) => company.id !== keepId)
					.map((company) => company.name)
					.join(zh ? "、" : ", ")}
			</p>
			<p>
				{zh
					? localizeUiText(
							language,
							"请选择最终保留的资料。全部所选客户的联系人将合并到主客户。",
						)
					: "Choose the values to retain. Contacts from all selected customers will belong to the main customer."}
			</p>
			<SimpleTable
				className="table-fixed [&_th]:whitespace-normal [&_th]:break-words"
				columns={[
					{
						header: zh ? localizeUiText(language, "字段") : "Field",
						width: "w-28",
					},
					...preview.data.companies.map((company) => ({
						header: company.name,
						width: "w-64",
					})),
				]}
			>
				{preview.data.fields.map((entry) => (
					<SimpleTableRow key={entry.field}>
						<TableCell className="whitespace-normal align-top">
							{zh
								? labels[entry.field]
								: (englishLabels[entry.field] ??
									entry.field.replace(/([A-Z])/g, " $1"))}
						</TableCell>
						{entry.values.map((source) => (
							<TableCell
								key={source.companyId}
								className="whitespace-normal align-top"
							>
								<Button
									className="h-auto min-h-8 w-full min-w-0 justify-start rounded-md py-2 whitespace-normal break-words text-left [overflow-wrap:anywhere]"
									aria-pressed={
										(choices[entry.field] ?? entry.defaultSourceId) ===
										source.companyId
									}
									disabled={busy || !allowed}
									variant={
										(choices[entry.field] ?? entry.defaultSourceId) ===
										source.companyId
											? "default"
											: "outline"
									}
									onClick={() =>
										setChoices((current) => ({
											...current,
											[entry.field]: source.companyId,
										}))
									}
								>
									{source.value ??
										(zh ? localizeUiText(language, "空") : "Empty")}
								</Button>
							</TableCell>
						))}
					</SimpleTableRow>
				))}
			</SimpleTable>
			<p>{zh ? localizeUiText(language, "跟进人") : "Followers"}</p>
			<SimpleTable
				columns={[
					{ header: zh ? localizeUiText(language, "成员") : "Member" },
					{ header: zh ? localizeUiText(language, "来源") : "From" },
					{ header: zh ? localizeUiText(language, "合并后") : "After merge" },
				]}
			>
				{preview.data.following.followers.map((entry) => (
					<SimpleTableRow key={entry.userId}>
						<TableCell>
							{entry.name}
							{entry.owner
								? zh
									? localizeUiText(language, "（负责人）")
									: " (owner)"
								: null}
							{entry.groupCompatible === false && !addToGroup ? (
								<Badge variant="destructive">
									{zh
										? localizeUiText(language, "不在主客户公海分组")
										: "Outside the main pool group"}
								</Badge>
							) : null}
						</TableCell>
						<TableCell>
							{entry.from === "KEEP"
								? zh
									? localizeUiText(language, "主客户")
									: "Main customer"
								: zh
									? localizeUiText(language, "合并客户")
									: "Merged customer"}
						</TableCell>
						<TableCell>{statusLabel(entry.status)}</TableCell>
					</SimpleTableRow>
				))}
			</SimpleTable>
			{outsideGroup ? (
				<Field orientation="horizontal">
					<Checkbox
						id="merge-add-followers-to-group"
						checked={addToGroup}
						disabled={busy || !allowed}
						onCheckedChange={(checked) => setAddToGroup(checked === true)}
					/>
					<FieldLabel htmlFor="merge-add-followers-to-group">
						{zh
							? localizeUiText(language, "添加所有跟进人至主客户所在的公海分组")
							: "Add all followers to the main customer's pool group"}
					</FieldLabel>
				</Field>
			) : null}
			{outsideGroup && !addToGroup ? (
				<p role="alert">
					{zh
						? localizeUiText(
								language,
								"合并后保留这些跟进人并生成分组异常审核，不会将他们加入主客户公海组。",
							)
						: "Merge retains these followers and creates an ownership review without adding them to the main customer's pool group."}
				</p>
			) : null}
			{error ? <p role="alert">{error}</p> : null}
			{error ? (
				<Button
					variant="outline"
					disabled={busy || preview.isFetching || !allowed}
					onClick={() => {
						setChoices({});
						setAddToGroup(true);
						setError(null);
						void preview.refetch();
					}}
				>
					{zh
						? localizeUiText(language, "重新读取并核对")
						: "Reload and review"}
				</Button>
			) : null}
			<Button variant="outline" disabled={busy} onClick={onCancel}>
				{zh ? localizeUiText(language, "取消") : "Cancel"}
			</Button>
			<Button
				disabled={busy || preview.isFetching || !allowed}
				onClick={() => void submit()}
			>
				{zh ? localizeUiText(language, "确认合并") : "Confirm merge"}
			</Button>
		</>
	);
}
