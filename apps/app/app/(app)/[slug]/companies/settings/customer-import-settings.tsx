"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SettingsActionBar } from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { canImportPublicCustomers } from "@/lib/customer-import-access";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { CustomerImportTasks } from "./customer-import-tasks";

type ImportField =
	RouterInputs["customerImport"]["preview"]["mapping"][number]["field"];
const builtinFields: { field: ImportField; zh: string; en: string }[] = [
	{ field: "name", zh: "客户名称（必选）", en: "Customer name (required)" },
	{ field: "shortName", zh: "公司简称", en: "Short name" },
	{ field: "customerNumber", zh: "客户编号", en: "Customer number" },
	{ field: "address", zh: "详细地址", en: "Address" },
	{
		field: "tagNames",
		zh: "标签（分号分隔）",
		en: "Tags (separated by semicolons)",
	},
	{ field: "poolGroupName", zh: "公海分组", en: "Public pool group" },
	{ field: "domain", zh: "客户域名", en: "Domain" },
	{ field: "leadSource", zh: "来源", en: "Source" },
	{ field: "customerType", zh: "客户类型", en: "Customer type" },
	{ field: "customerLevel", zh: "客户等级", en: "Customer level" },
	{ field: "customerStageName", zh: "客户阶段", en: "Customer stage" },
	{ field: "industry", zh: "行业", en: "Industry" },
	{ field: "productInterest", zh: "产品兴趣", en: "Product interest" },
	{ field: "website", zh: "公司网址", en: "Website" },
	{ field: "country", zh: "国家地区", en: "Country / region" },
	{ field: "phone", zh: "座机", en: "Company phone" },
	{ field: "fax", zh: "传真", en: "Fax" },
	{ field: "description", zh: "公司备注", en: "Company notes" },
	{ field: "contactFirstName", zh: "联系人名", en: "Contact first name" },
	{ field: "contactLastName", zh: "联系人姓", en: "Contact last name" },
	{ field: "contactEmail", zh: "联系人邮箱", en: "Contact email" },
	{ field: "contactPhone", zh: "联系人电话", en: "Contact phone" },
	{ field: "contactTitle", zh: "职位", en: "Contact title" },
	{ field: "contactLinkedinUrl", zh: "LinkedIn", en: "LinkedIn" },
	{ field: "contactTwitterUrl", zh: "Twitter", en: "Twitter" },
	{ field: "contactFacebookUrl", zh: "Facebook", en: "Facebook" },
	{ field: "contactGender", zh: "性别", en: "Gender" },
	{ field: "contactNotes", zh: "联系人备注", en: "Contact notes" },
];

export function CustomerImportSettings() {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const requestId = useRef<string | null>(null);
	const [jobId, setJobId] = useState<string | null>(null);
	const [confirm, setConfirm] = useState(false);
	const { language } = useLanguage();
	const zh = language !== "en";
	const access = useAccess();
	const canPublicImport = canImportPublicCustomers(access.permission);
	const canPrivateImport = access.can("company", "create");
	const [selectedTarget, setSelectedTarget] = useState<
		"PRIVATE" | "PUBLIC" | null
	>(null);
	const target = selectedTarget ?? (canPrivateImport ? "PRIVATE" : "PUBLIC");
	const canTarget = target === "PUBLIC" ? canPublicImport : canPrivateImport;
	const [poolGroupId, setPoolGroupId] = useState<string | null>(null);
	const poolGroups = useQuery({
		...trpc.customerImport.poolGroups.queryOptions({ target }),
		enabled: !access.pending && canTarget,
		refetchInterval: 15000,
	});
	const selectedPoolGroupId = poolGroups.data?.groups.some(
		(group) => group.id === poolGroupId,
	)
		? poolGroupId
		: (poolGroups.data?.defaultGroupId ?? null);
	const groupsReady =
		!poolGroups.isPending &&
		!poolGroups.isError &&
		(!poolGroups.data?.enabled || selectedPoolGroupId !== null);
	const id = useId();
	const generation = useRef(0);
	const [source, setSource] = useState<
		RouterInputs["customerImport"]["inspect"] | null
	>(null);
	const [headers, setHeaders] = useState<string[]>([]);
	const [mapping, setMapping] = useState<Partial<Record<ImportField, string>>>(
		{},
	);
	const [error, setError] = useState<string | null>(null);
	const [reading, setReading] = useState(false);
	const [previewPage, setPreviewPage] = useState(0);
	const [result, setResult] = useState<
		RouterOutputs["customerImport"]["preview"] | null
	>(null);
	const inspect = useMutation(trpc.customerImport.inspect.mutationOptions());
	const fields = [
		...builtinFields,
		...(inspect.data?.customFields ?? []).map((field) => ({
			field: `custom_${field.id}`,
			zh: `${localizeUiText(language, "自定义字段")} · ${field.name}${field.required ? ` (${localizeUiText(language, "必填")})` : ""}`,
			en: `Custom field · ${field.name}${field.required ? " (required)" : ""}`,
		})),
	];
	const preview = useMutation(trpc.customerImport.preview.mutationOptions());
	const start = useMutation(trpc.customerImport.start.mutationOptions());
	const busy =
		reading || inspect.isPending || preview.isPending || start.isPending;
	const companyCount =
		result?.rows.filter(
			(row) => row.valid && row.data?.groupRootRecordNumber === undefined,
		).length ?? 0;
	const contactCount =
		result?.rows.filter((row) => row.valid && row.data?.contact).length ?? 0;
	const previewIsCurrent = result?.organizationPoolSelection
		? poolGroups.data?.enabled &&
			result.organizationPoolSelection.groupId === selectedPoolGroupId &&
			result.organizationPoolSelection.settingsVersion ===
				poolGroups.data.settingsVersion &&
			poolGroups.data.groups.some(
				(group) =>
					group.id === selectedPoolGroupId &&
					group.version === result.organizationPoolSelection?.groupVersion,
			)
		: !poolGroups.data?.enabled;
	const columns = fields.flatMap(({ field }) => {
		const value = mapping[field];
		return value && value !== "none" ? [{ field, column: Number(value) }] : [];
	});
	const chooseFile = async (file?: File) => {
		const current = ++generation.current;
		requestId.current = null;
		setError(null);
		setResult(null);
		setPreviewPage(0);
		setHeaders([]);
		setSource(null);
		setMapping({});
		if (!file) return;
		if (file.size > 5_000_000) {
			setError(
				zh ? localizeUiText(language, "文件超过 5 MB") : "File exceeds 5 MB",
			);
			return;
		}
		setReading(true);
		try {
			const bytes = new Uint8Array(await file.arrayBuffer());
			let binary = "";
			for (let offset = 0; offset < bytes.length; offset += 8192)
				binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
			const next = { file: { name: file.name, base64: btoa(binary) } };
			const inspected = await inspect.mutateAsync(next);
			if (generation.current !== current) return;
			setSource(next);
			setHeaders(inspected.headers);
			setMapping({ name: "0" });
		} catch (failure) {
			if (generation.current === current)
				setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			if (generation.current === current) setReading(false);
		}
	};
	if (access.pending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取导入权限…")
					: "Loading import permissions…"}
			</p>
		);
	if (!canPrivateImport && !canPublicImport)
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "当前角色没有客户或公海客户创建权限")
						: "You cannot create customers in either destination."}
				</AlertDescription>
			</Alert>
		);
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar>
				<h2>{zh ? localizeUiText(language, "客户导入") : "Customer import"}</h2>
			</SettingsActionBar>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={`${id}-target`}>
						{zh ? localizeUiText(language, "导入到") : "Import destination"}
					</FieldLabel>
					<Select
						value={target}
						disabled={busy}
						onValueChange={(value) => {
							setSelectedTarget(value as "PRIVATE" | "PUBLIC");
							setPoolGroupId(null);
							setResult(null);
							setError(null);
							requestId.current = null;
						}}
					>
						<SelectTrigger id={`${id}-target`}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="PRIVATE" disabled={!canPrivateImport}>
								{zh ? localizeUiText(language, "客户列表") : "Customer list"}
							</SelectItem>
							<SelectItem value="PUBLIC" disabled={!canPublicImport}>
								{zh ? localizeUiText(language, "公海") : "Public pool"}
							</SelectItem>
						</SelectContent>
					</Select>
				</Field>
				{poolGroups.data?.enabled ? (
					<Field>
						<FieldLabel htmlFor={`${id}-pool-group`}>
							{zh
								? localizeUiText(language, "客户归属公海组")
								: "Customer pool group"}
						</FieldLabel>
						<Select
							value={selectedPoolGroupId ?? ""}
							disabled={busy || poolGroups.isFetching}
							onValueChange={(value) => {
								setPoolGroupId(value);
								setResult(null);
								setConfirm(false);
								setError(null);
								requestId.current = null;
							}}
						>
							<SelectTrigger id={`${id}-pool-group`}>
								<SelectValue
									placeholder={
										zh
											? localizeUiText(language, "请选择公海组")
											: "Select a pool group"
									}
								/>
							</SelectTrigger>
							<SelectContent>
								{poolGroups.data.groups.map((group) => (
									<SelectItem key={group.id} value={group.id}>
										{group.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
				) : null}
				{poolGroups.isError ? (
					<Alert>
						<AlertDescription>{poolGroups.error.message}</AlertDescription>
					</Alert>
				) : null}
				<Field>
					<FieldLabel htmlFor={`${id}-file`}>
						{zh
							? localizeUiText(
									language,
									"上传 Excel 或 CSV（最多 10000 条、5 MB）",
								)
							: "Upload Excel or CSV (up to 10000 records, 5 MB)"}
					</FieldLabel>
					<Input
						id={`${id}-file`}
						type="file"
						accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
						disabled={busy}
						onChange={(event) => chooseFile(event.target.files?.[0])}
					/>
				</Field>
				<p>
					{zh
						? localizeUiText(
								language,
								"同一客户有多个联系人时，请分多行填写，并保持公司信息一致。",
							)
						: "Use one row per contact and keep company details consistent for the same customer."}
				</p>
				{headers.length > 0 &&
					fields.map(({ field, zh: labelZh, en }) => (
						<Field key={field}>
							<FieldLabel htmlFor={`${id}-${field}`}>
								{zh ? labelZh : en}
							</FieldLabel>
							<Select
								value={mapping[field] ?? "none"}
								disabled={busy}
								onValueChange={(column) => {
									requestId.current = null;
									setMapping({ ...mapping, [field]: column });
									setResult(null);
									setError(null);
								}}
							>
								<SelectTrigger id={`${id}-${field}`}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="none">
										{zh
											? localizeUiText(language, "不导入此字段")
											: "Skip this field"}
									</SelectItem>
									{headers.map((header, column) => (
										<SelectItem key={header} value={String(column)}>
											{column + 1}. {header}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
					))}
				{error && (
					<Alert>
						<AlertDescription>{error}</AlertDescription>
					</Alert>
				)}
				<Button
					disabled={
						busy ||
						!canTarget ||
						!groupsReady ||
						!source ||
						!columns.some((column) => column.field === "name")
					}
					onClick={async () => {
						setError(null);
						setResult(null);
						try {
							if (!source || !canTarget || !groupsReady) return;
							setSelectedTarget(target);
							setPreviewPage(0);
							setResult(
								await preview.mutateAsync({
									...source,
									target,
									poolGroupId: poolGroups.data?.enabled
										? selectedPoolGroupId
										: undefined,
									mapping: columns,
								}),
							);
						} catch (failure) {
							setError(
								failure instanceof Error ? failure.message : String(failure),
							);
						}
					}}
				>
					{zh ? localizeUiText(language, "校验并预览") : "Validate and preview"}
				</Button>
				{result && (
					<>
						{!previewIsCurrent ? (
							<Alert>
								<AlertDescription>
									{zh
										? localizeUiText(
												language,
												"公海组归属配置已变化，请重新校验并预览。",
											)
										: "Pool group settings changed. Validate and preview again."}
								</AlertDescription>
							</Alert>
						) : null}
						<p>
							{zh
								? localizeUiText(language, {
										parts: ["共 ", " 条，可导入 ", " 条，错误 ", " 条"],
										values: [
											result.total,
											result.valid,
											result.total - result.valid,
										],
									})
								: `${result.total} records, ${result.valid} valid, ${result.total - result.valid} invalid`}
						</p>
						<p>
							{zh
								? localizeUiText(language, {
										parts: ["预计创建 ", " 个客户、", " 个联系人"],
										values: [companyCount, contactCount],
									})
								: `${companyCount} customers and ${contactCount} contacts to create`}
						</p>
						<SimpleTable
							density="settings"
							columns={[
								{
									header: zh ? localizeUiText(language, "记录号") : "Record",
								},
								{
									header: zh
										? localizeUiText(language, "客户名称")
										: "Customer",
								},
								{
									header: zh ? localizeUiText(language, "联系人") : "Contact",
								},
								{
									header: zh
										? localizeUiText(language, "状态／错误")
										: "Status / errors",
								},
							]}
						>
							{result.rows
								.slice(previewPage * 50, (previewPage + 1) * 50)
								.map((row) => (
									<SimpleTableRow key={row.recordNumber}>
										<TableCell>{row.recordNumber}</TableCell>
										<TableCell>{row.data?.name ?? "—"}</TableCell>
										<TableCell>
											{[
												row.data?.contact?.firstName,
												row.data?.contact?.lastName,
											]
												.filter(Boolean)
												.join(" ") || "—"}
										</TableCell>
										<TableCell>
											{row.valid
												? zh
													? localizeUiText(language, "校验通过")
													: "Valid"
												: row.errors.join("; ")}
											{row.data?.groupRootRecordNumber !== undefined &&
												(zh
													? localizeUiText(language, {
															parts: [" · 关联第 ", " 条客户"],
															values: [row.data.groupRootRecordNumber],
														})
													: ` · Customer from record ${row.data.groupRootRecordNumber}`)}
										</TableCell>
									</SimpleTableRow>
								))}
						</SimpleTable>
						{result.rows.length > 50 && (
							<>
								<p>
									{previewPage + 1} / {Math.ceil(result.rows.length / 50)}
								</p>
								<SettingsActionBar
									actions={
										<>
											<Button
												type="button"
												variant="outline"
												disabled={previewPage === 0}
												onClick={() => setPreviewPage((page) => page - 1)}
											>
												{zh ? localizeUiText(language, "上一页") : "Previous"}
											</Button>
											<Button
												type="button"
												variant="outline"
												disabled={(previewPage + 1) * 50 >= result.rows.length}
												onClick={() => setPreviewPage((page) => page + 1)}
											>
												{zh ? localizeUiText(language, "下一页") : "Next"}
											</Button>
										</>
									}
								/>
							</>
						)}
						<Alert>
							<AlertDescription>
								{zh
									? localizeUiText(language, "当前为预览，尚未写入客户。")
									: "Preview only. No customers have been created."}
								{result.rows.some(
									(row) =>
										row.valid &&
										row.data?.groupRootRecordNumber === undefined &&
										!row.data?.customerNumber,
								) && (
									<p>
										{zh
											? localizeUiText(
													language,
													"空客户编号将在导入时从已有最大数字编号继续自增。同一客户的多位联系人共用一个编号，已填写的编号保持原值。",
												)
											: "Blank customer numbers will be generated after the highest existing numeric number during import. Contacts for the same customer share one number; supplied numbers are preserved."}
									</p>
								)}
							</AlertDescription>
						</Alert>
						<Button
							disabled={
								busy ||
								!canTarget ||
								result.valid === 0 ||
								result.rows.some(
									(row) => row.valid && row.data?.importTarget !== target,
								)
							}
							onClick={(event) => {
								rememberTrigger(event.currentTarget);
								setConfirm(true);
							}}
						>
							{zh
								? localizeUiText(language, "提交导入任务")
								: "Submit import task"}
						</Button>
					</>
				)}
				<CustomerImportTasks jobId={jobId} select={setJobId} />
				<Dialog
					open={
						confirm && canTarget && groupsReady && Boolean(previewIsCurrent)
					}
					onOpenChange={(open) => {
						if (!start.isPending) setConfirm(open);
					}}
				>
					<DialogContent onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>
								{zh
									? localizeUiText(language, "确认导入范围")
									: "Confirm import scope"}
							</DialogTitle>
							<DialogDescription>
								{zh
									? localizeUiText(language, {
											parts: [
												"导入到",
												"：包含 ",
												" 条有效记录，预计创建 ",
												" 个客户、",
												" 个联系人。错误记录不会创建客户；提交后可执行任务，取消仅停止尚未处理的记录。",
											],
											values: [
												target === "PUBLIC" ? "公海" : "客户列表",
												result?.valid ?? 0,
												companyCount,
												contactCount,
											],
										})
									: `Import to ${target === "PUBLIC" ? "public pool" : "customer list"}: ${result?.valid ?? 0} valid records, ${companyCount} customers and ${contactCount} contacts. Invalid records will not create customers. Run the task after submission; canceling stops remaining records.`}
							</DialogDescription>
						</DialogHeader>
						{error && (
							<Alert>
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						)}
						<DialogFooter>
							<Button
								variant="outline"
								disabled={start.isPending}
								onClick={() => setConfirm(false)}
							>
								{zh ? localizeUiText(language, "返回") : "Back"}
							</Button>
							<Button
								disabled={
									start.isPending ||
									!canTarget ||
									!groupsReady ||
									!previewIsCurrent ||
									!result?.valid ||
									result.rows.some(
										(row) => row.valid && row.data?.importTarget !== target,
									)
								}
								onClick={async () => {
									if (
										!result ||
										!source ||
										start.isPending ||
										!canTarget ||
										!groupsReady ||
										!previewIsCurrent
									)
										return;
									setError(null);
									requestId.current ??= crypto.randomUUID();
									try {
										const task = await start.mutateAsync({
											...source,
											target,
											poolGroupId: poolGroups.data?.enabled
												? selectedPoolGroupId
												: undefined,
											expectedOrganizationPoolSelection:
												result.organizationPoolSelection,
											mapping: columns,
											expectedCustomFieldDefinitions:
												result.customFieldDefinitions,
											requestId: requestId.current,
											expectedValidRecordNumbers: result.rows
												.filter((row) => row.valid)
												.map((row) => row.recordNumber),
										});
										setJobId(task.id);
										setConfirm(false);
										await client.invalidateQueries({
											queryKey: trpc.customerImport.pathKey(),
										});
									} catch (failure) {
										setError(
											failure instanceof Error
												? failure.message
												: String(failure),
										);
									}
								}}
							>
								{zh ? localizeUiText(language, "创建任务") : "Create task"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			</FieldGroup>
		</section>
	);
}
