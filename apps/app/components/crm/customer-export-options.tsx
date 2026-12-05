"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useCustomerFields } from "@/lib/use-customer-fields";

export type CustomerExportColumn = NonNullable<
	RouterInputs["companies"]["exportSelected"]["columns"]
>[number];
const builtinFields: { key: CustomerExportColumn; zh: string; en: string }[] = [
	{ key: "name", zh: "客户名称", en: "Customer name" },
	{ key: "country", zh: "国家地区", en: "Country / region" },
	{ key: "industry", zh: "行业", en: "Industry" },
	{ key: "website", zh: "公司网址", en: "Website" },
	{ key: "phone", zh: "电话", en: "Phone" },
	{ key: "fax", zh: "传真", en: "Fax" },
	{ key: "email", zh: "邮箱", en: "Email" },
	{ key: "city", zh: "城市", en: "City" },
	{ key: "customerLevel", zh: "客户等级", en: "Customer level" },
	{ key: "leadSource", zh: "客户来源", en: "Customer source" },
	{ key: "mainProducts", zh: "主营产品", en: "Main products" },
	{ key: "productInterest", zh: "产品兴趣", en: "Product interest" },
	{ key: "language", zh: "语言", en: "Language" },
	{ key: "timezone", zh: "时区", en: "Timezone" },
	{ key: "description", zh: "客户描述", en: "Description" },
	{ key: "customerStage", zh: "客户阶段", en: "Customer stage" },
	{ key: "businessType", zh: "业务类型", en: "Business type" },
	{ key: "customerStarRating", zh: "客户星级", en: "Customer stars" },
	{ key: "createdAt", zh: "创建时间（UTC）", en: "Created at (UTC)" },
	{ key: "updatedAt", zh: "更新时间（UTC）", en: "Updated at (UTC)" },
	{ key: "purchaseIntent", zh: "购买意向", en: "Purchase intent" },
	{ key: "annualPurchaseBand", zh: "年度采购额", en: "Annual purchases" },
	{ key: "customerType", zh: "客户类型", en: "Customer type" },
	{ key: "customerGroups", zh: "客户分组", en: "Customer groups" },
	{ key: "companyTags", zh: "公司标签", en: "Company tags" },
	{ key: "personalTags", zh: "我的标签", en: "My tags" },
	{ key: "ownerName", zh: "负责人", en: "Owner" },
	{ key: "primaryContactName", zh: "主要联系人", en: "Primary contact" },
	{
		key: "primaryContactEmail",
		zh: "主要联系人邮箱",
		en: "Primary contact email",
	},
	{
		key: "primaryContactPhone",
		zh: "主要联系人电话",
		en: "Primary contact phone",
	},
];

export function CustomerExportOptions({
	appearance,
	disabled,
	canExportContacts,
	count,
	onDownload,
	mode = "immediate",
	target = "selected",
	customFields = [],
}: {
	appearance?: "settings";
	disabled: boolean;
	canExportContacts: boolean;
	count: number;
	onDownload: (columns: CustomerExportColumn[]) => Promise<boolean>;
	mode?: "immediate" | "queued";
	target?: "selected" | "filtered";
	customFields?: { id: string; name: string }[];
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const fieldPermission = useCustomerFields("company");
	const id = useId();
	const dialog = useDialogReturnFocus();
	const fields = [
		...builtinFields,
		...customFields.map((field) => ({
			key: `custom_${field.id}`,
			zh: `${localizeUiText(language, "自定义字段")} · ${field.name}`,
			en: `Custom field · ${field.name}`,
		})),
	];
	const [open, setOpen] = useState(false);
	const [selected, setSelected] = useState<CustomerExportColumn[]>(
		fields.slice(0, 5).map((field) => field.key),
	);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const allowedField = (key: CustomerExportColumn) =>
		fieldPermission.can(key, "export") &&
		(canExportContacts || !key.startsWith("primaryContact"));
	const forbiddenSelection = selected.some(
		(key) => !allowedField(key) || !fields.some((field) => field.key === key),
	);
	const download = async () => {
		if (
			lock.current ||
			disabled ||
			forbiddenSelection ||
			!selected.length ||
			!count
		)
			return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			if (
				await onDownload(
					fields
						.filter((field) => selected.includes(field.key))
						.map((field) => field.key),
				)
			)
				setOpen(false);
		} catch (error) {
			setError(error instanceof Error ? error.message : String(error));
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	return (
		<>
			<Button
				variant={appearance === "settings" ? "default" : "outline"}
				disabled={disabled || working || !count}
				onClick={(event) => {
					if (appearance === "settings")
						dialog.rememberTrigger(event.currentTarget);
					setOpen(true);
				}}
			>
				{mode === "queued"
					? zh
						? target === "filtered"
							? localizeUiText(language, "选取自定义字段")
							: localizeUiText(language, "后台导出所选客户")
						: target === "filtered"
							? "Choose export fields"
							: "Queue selected customers for export"
					: zh
						? localizeUiText(language, "导出所选客户 CSV")
						: "Export selected customers as CSV"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(next) => {
					if (!working) setOpen(next);
				}}
			>
				<DialogContent
					scrollable
					onCloseAutoFocus={
						appearance === "settings" ? dialog.restoreFocus : undefined
					}
				>
					{language === "zh-Hant" && (
						<p>下載檔案的固定欄位名稱仍使用簡體中文；客戶資料保持原值。</p>
					)}
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "选择导出字段")
								: "Choose export fields"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: [
											"导出 ",
											" 个客户。字段按下列顺序排列；联系人字段需要联系人读取及导出权限。",
										],
										values: [count],
									})
								: `Export ${count} customers. Columns follow the order below; contact fields require contact read and export permissions.`}
						</DialogDescription>
						{mode === "queued" && (
							<DialogDescription>
								{zh
									? localizeUiText(
											language,
											"提交后在客户导出页查看状态并下载文件。失败重试会沿用未确认请求。",
										)
									: "Track status and download the file on Customer exports. Retrying uses the unconfirmed request."}
							</DialogDescription>
						)}
					</DialogHeader>
					<Button
						variant="outline"
						disabled={disabled || working}
						onClick={() =>
							setSelected(
								fields
									.filter((field) => allowedField(field.key))
									.map((field) => field.key),
							)
						}
					>
						{zh
							? localizeUiText(language, "选择全部可导出字段")
							: "Select all permitted fields"}
					</Button>
					<FieldGroup>
						{fields.map((field) => (
							<Field key={field.key} orientation="horizontal">
								<Checkbox
									id={`${id}-${field.key}`}
									checked={selected.includes(field.key)}
									disabled={
										disabled ||
										working ||
										(!allowedField(field.key) && !selected.includes(field.key))
									}
									onCheckedChange={(checked) =>
										setSelected((current) =>
											checked === true
												? [
														...current.filter((key) => key !== field.key),
														field.key,
													]
												: current.filter((key) => key !== field.key),
										)
									}
								/>
								<FieldLabel htmlFor={`${id}-${field.key}`}>
									{localizeUiText(language, field.zh, field.en)}
								</FieldLabel>
							</Field>
						))}
					</FieldGroup>
					{forbiddenSelection && (
						<Alert>
							<AlertDescription>
								{zh
									? localizeUiText(
											language,
											"联系人导出权限已不可用，请取消联系人字段或重新选择全部可导出字段。",
										)
									: "Contact export permissions are unavailable. Clear contact fields or select all permitted fields again."}
							</AlertDescription>
						</Alert>
					)}
					{error && (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={working}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={
								disabled ||
								working ||
								forbiddenSelection ||
								!selected.length ||
								!count
							}
							onClick={() => void download()}
						>
							{working
								? zh
									? mode === "queued"
										? localizeUiText(language, "正在提交…")
										: localizeUiText(language, "正在导出…")
									: mode === "queued"
										? "Submitting…"
										: "Exporting…"
								: zh
									? mode === "queued"
										? localizeUiText(language, "提交导出任务")
										: localizeUiText(language, "导出 CSV")
									: mode === "queued"
										? "Submit export task"
										: "Export CSV"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
