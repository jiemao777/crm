"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { Switch } from "@crm/ui/components/switch";
import { TableCell } from "@crm/ui/components/table";
import { TablePagination } from "@crm/ui/components/table-pagination";
import { ToggleGroup, ToggleGroupItem } from "@crm/ui/components/toggle-group";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTablePaginationLabels } from "@/components/data-table/localized-data-table";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type FieldType = "TEXT" | "NUMBER" | "DATE";

type Draft = {
	id?: string;
	version?: number;
	name: string;
	type: FieldType;
	required: boolean;
	visible: boolean;
	editable: boolean;
	position: number;
};

const EMPTY: Draft = {
	name: "",
	type: "TEXT",
	required: false,
	visible: true,
	editable: true,
	position: 0,
};

export function CustomerFieldSettingsDescription() {
	const { language } = useLanguage();
	return localizeUiText(
		language,
		"在公司信息中添加团队需要记录的客户字段。",
		"Add fields your team needs on company records.",
	);
}

export function CustomerFieldSettings({
	standalone = false,
}: {
	standalone?: boolean;
} = {}) {
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const permission = access.permission;
	const privileged =
		!!permission && ["owner", "admin"].includes(permission.systemRole);
	const read =
		!!permission &&
		(privileged ||
			(permission.enabled &&
				grantScopes(permission.grants, "settings", "read").includes("all")));
	const manage =
		!!permission &&
		(privileged ||
			(permission.enabled &&
				grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)));
	if (access.pending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取权限…")
					: "Loading permissions…"}
			</p>
		);
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{access.reason ||
						(zh
							? localizeUiText(language, "没有自定义字段读取权限")
							: "You cannot read custom fields.")}
				</AlertDescription>
				<Button variant="outline" onClick={() => void access.retry()}>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	return (
		<FieldDefinitions
			key={JSON.stringify(permission)}
			manage={manage}
			standalone={standalone}
		/>
	);
}

function typeLabel(type: FieldType, language: "zh" | "zh-Hant" | "en") {
	if (language === "en")
		return type === "TEXT" ? "Text" : type === "NUMBER" ? "Number" : "Date";
	return type === "TEXT"
		? localizeUiText(language, "文本")
		: type === "NUMBER"
			? localizeUiText(language, "数字")
			: localizeUiText(language, "日期");
}

function FieldDefinitions({
	manage,
	standalone,
}: {
	manage: boolean;
	standalone: boolean;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const trpc = useTRPC();
	const client = useQueryClient();
	const [page, setPage] = useState(1);
	const [editorOpen, setEditorOpen] = useState(false);
	const labels = useTablePaginationLabels();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const query = useQuery(
		trpc.customerFields.list.queryOptions(standalone ? { page } : {}),
	);
	const save = useMutation(trpc.customerFields.save.mutationOptions());
	const remove = useMutation(trpc.customerFields.delete.mutationOptions());
	const [draft, setDraft] = useState<Draft>(EMPTY);
	const [error, setError] = useState<string | null>(null);
	const [removing, setRemoving] = useState<{
		id: string;
		version: number;
		name: string;
	} | null>(null);
	const lock = useRef(false);
	const dialogTrigger = useRef<HTMLButtonElement>(null);
	function returnFocus(event: Event) {
		const trigger = dialogTrigger.current;
		dialogTrigger.current = null;
		if (!trigger?.isConnected) return;
		event.preventDefault();
		trigger.focus();
	}
	const refresh = async () => {
		await client.invalidateQueries({
			queryKey: trpc.customerFields.list.pathKey(),
		});
	};
	const submit = async () => {
		if (!manage || lock.current || draft.name.trim() === "") return;
		lock.current = true;
		setError(null);
		try {
			await save.mutateAsync({
				...(draft.id ? { id: draft.id, version: draft.version } : {}),
				name: draft.name.trim(),
				type: draft.type,
				required: draft.required,
				visible: draft.visible,
				editable: draft.editable,
				position: draft.position,
			});
			setDraft(EMPTY);
			setEditorOpen(false);
			await refresh();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
			await refresh();
		} finally {
			lock.current = false;
		}
	};
	if (query.isPending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取自定义字段…")
					: "Loading custom fields…"}
			</p>
		);
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button variant="outline" onClick={() => void query.refetch()}>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	const rows = query.data?.rows ?? [];
	const editor = (
		<FieldGroup>
			<Field>
				<FieldLabel htmlFor="custom-field-name">
					{zh ? localizeUiText(language, "字段名称") : "Field name"}
				</FieldLabel>
				<Input
					id="custom-field-name"
					maxLength={40}
					value={draft.name}
					disabled={!manage || save.isPending}
					onChange={(event) => setDraft({ ...draft, name: event.target.value })}
				/>
			</Field>
			<Field>
				<FieldLabel>
					{zh ? localizeUiText(language, "字段类型") : "Field type"}
				</FieldLabel>
				<ToggleGroup
					type="single"
					value={draft.type}
					disabled={!manage || save.isPending}
					onValueChange={(next) =>
						next && setDraft({ ...draft, type: next as FieldType })
					}
				>
					{(["TEXT", "NUMBER", "DATE"] as const).map((type) => (
						<ToggleGroupItem key={type} value={type}>
							{typeLabel(type, language)}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
			</Field>
			<Field>
				<FieldLabel htmlFor="custom-field-position">
					{zh ? localizeUiText(language, "排序") : "Order"}
				</FieldLabel>
				<Input
					id="custom-field-position"
					inputMode="numeric"
					value={String(draft.position)}
					disabled={!manage || save.isPending}
					onChange={(event) =>
						setDraft({
							...draft,
							position: Number.parseInt(event.target.value, 10) || 0,
						})
					}
				/>
			</Field>
			<Field orientation="horizontal">
				<FieldLabel htmlFor="custom-field-required">
					{zh ? localizeUiText(language, "必填") : "Required"}
				</FieldLabel>
				<Switch
					id="custom-field-required"
					checked={draft.required}
					disabled={!manage || save.isPending}
					onCheckedChange={(checked) =>
						setDraft({ ...draft, required: checked })
					}
				/>
			</Field>
			<Field orientation="horizontal">
				<FieldLabel htmlFor="custom-field-visible">
					{zh ? localizeUiText(language, "可见") : "Visible"}
				</FieldLabel>
				<Switch
					id="custom-field-visible"
					checked={draft.visible}
					disabled={!manage || save.isPending}
					onCheckedChange={(checked) =>
						setDraft({ ...draft, visible: checked })
					}
				/>
			</Field>
			<Field orientation="horizontal">
				<FieldLabel htmlFor="custom-field-editable">
					{zh ? localizeUiText(language, "在表单中显示") : "Show in forms"}
				</FieldLabel>
				<Switch
					id="custom-field-editable"
					checked={draft.editable}
					disabled={!manage || save.isPending}
					onCheckedChange={(checked) =>
						setDraft({ ...draft, editable: checked })
					}
				/>
			</Field>
			<FieldDescription>
				{zh
					? localizeUiText(
							language,
							"隐藏的字段保留已填写的值，只是不在记录上展示。",
						)
					: "Hidden fields keep their saved values; they just stop showing on records."}
			</FieldDescription>
			{error && <p role="alert">{error}</p>}
			<Field orientation="horizontal">
				<Button
					variant="default"
					disabled={!manage || save.isPending || draft.name.trim() === ""}
					onClick={() => void submit()}
				>
					{draft.id
						? zh
							? localizeUiText(language, "保存字段")
							: "Save field"
						: zh
							? localizeUiText(language, "新增字段")
							: "Add field"}
				</Button>
				{(standalone || draft.id) && (
					<Button
						variant="ghost"
						disabled={save.isPending}
						onClick={() => {
							setDraft(EMPTY);
							setEditorOpen(false);
							setError(null);
						}}
					>
						{zh ? localizeUiText(language, "取消编辑") : "Cancel edit"}
					</Button>
				)}
			</Field>
		</FieldGroup>
	);
	const rowActions = (row: (typeof rows)[number]) => {
		const actions = (
			<>
				<Button
					variant={standalone ? "link" : "outline"}
					size="sm"
					disabled={!manage}
					onClick={(event) => {
						dialogTrigger.current = event.currentTarget;
						setDraft({
							id: row.id,
							version: row.version,
							name: row.name,
							type: row.type as FieldType,
							required: row.required,
							visible: row.visible,
							editable: row.editable,
							position: row.position,
						});
						setError(null);
						setEditorOpen(true);
					}}
				>
					{zh ? localizeUiText(language, "编辑") : "Edit"}
				</Button>
				<Button
					variant={standalone ? "destructive-link" : "outline"}
					size="sm"
					disabled={!manage}
					onClick={(event) => {
						dialogTrigger.current = event.currentTarget;
						remove.reset();
						setRemoving({
							id: row.id,
							version: row.version,
							name: row.name,
						});
					}}
				>
					{zh ? localizeUiText(language, "删除字段") : "Delete"}
				</Button>
			</>
		);
		return standalone ? (
			<SettingsRowActions>{actions}</SettingsRowActions>
		) : (
			actions
		);
	};
	const pages = Math.max(1, Math.ceil(query.data.total / query.data.pageSize));

	return (
		<div className="grid min-w-0 grid-cols-1 gap-4">
			{standalone ? (
				<>
					{manage && (
						<SettingsActionBar
							actions={
								<Button
									onClick={(event) => {
										dialogTrigger.current = event.currentTarget;
										setDraft(EMPTY);
										setError(null);
										setEditorOpen(true);
									}}
								>
									{text("新增字段", "Add field")}
								</Button>
							}
						/>
					)}
					<SimpleTable
						density="settings"
						columns={[
							{ header: text("字段", "Field") },
							{ header: text("类型", "Type") },
							{ header: text("可见于", "Visible in") },
							{ header: text("归属", "Record section") },
							{ header: text("操作", "Actions"), align: "right" },
						]}
					>
						{rows.length ? (
							rows.map((row) => (
								<SimpleTableRow key={row.id}>
									<TableCell>{row.name}</TableCell>
									<TableCell>
										{typeLabel(row.type as FieldType, language)}
									</TableCell>
									<TableCell>
										{text("客户管理", "Customer management")}
									</TableCell>
									<TableCell>
										{text("公司信息", "Company information")}
									</TableCell>
									<TableCell className="text-right">
										{manage ? rowActions(row) : "—"}
									</TableCell>
								</SimpleTableRow>
							))
						) : (
							<SimpleTableRow>
								<TableCell colSpan={5}>
									<SettingsEmpty>
										{text("暂无自定义字段", "No custom fields yet")}
									</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						)}
					</SimpleTable>
					{(pages > 1 || page > 1) && (
						<TablePagination
							alignment="end"
							page={page}
							totalPages={pages}
							total={query.data.total}
							pageSize={query.data.pageSize}
							labels={labels}
							onPageChange={setPage}
						/>
					)}
					<Dialog
						open={editorOpen}
						onOpenChange={(open) => {
							if (!save.isPending) setEditorOpen(open);
						}}
					>
						<DialogContent
							scrollable
							aria-describedby={undefined}
							onCloseAutoFocus={returnFocus}
						>
							<DialogHeader>
								<DialogTitle>
									{draft.id
										? text("编辑字段", "Edit field")
										: text("新增字段", "Add field")}
								</DialogTitle>
							</DialogHeader>
							{editor}
						</DialogContent>
					</Dialog>
				</>
			) : (
				<>
					<Card>
						<CardHeader>
							<CardTitle>
								{zh ? localizeUiText(language, "自定义字段") : "Custom fields"}
							</CardTitle>
							<CardDescription>
								{zh
									? localizeUiText(
											language,
											"自定义字段只用于客户与联系人的资料展示，不参与判重与筛选。",
										)
									: "Custom fields only appear on customer and contact records. They never join duplicate checks or filters."}
							</CardDescription>
						</CardHeader>
						<CardContent>{editor}</CardContent>
					</Card>
					<Card>
						<CardHeader>
							<CardTitle>
								{zh ? localizeUiText(language, "已定义字段") : "Defined fields"}
							</CardTitle>
						</CardHeader>
						<CardContent>
							{rows.length === 0 ? (
								<p>
									{zh
										? localizeUiText(language, "暂无自定义字段")
										: "No custom fields yet"}
								</p>
							) : (
								<div className="grid gap-2">
									{rows.map((row) => (
										<div
											key={row.id}
											className="flex flex-wrap items-center gap-2"
										>
											<span>{row.name}</span>
											<Badge variant="secondary">
												{typeLabel(row.type as FieldType, language)}
											</Badge>
											{row.required && (
												<Badge variant="outline">
													{zh ? localizeUiText(language, "必填") : "Required"}
												</Badge>
											)}
											{row.visible ? null : (
												<Badge variant="outline">
													{zh ? localizeUiText(language, "隐藏") : "Hidden"}
												</Badge>
											)}
											{rowActions(row)}
										</div>
									))}
								</div>
							)}
						</CardContent>
					</Card>
				</>
			)}
			<Dialog
				open={removing !== null}
				onOpenChange={(open) => {
					if (!open) setRemoving(null);
				}}
			>
				<DialogContent onCloseAutoFocus={returnFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh ? localizeUiText(language, "删除字段") : "Delete field"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: ["确认删除「", "」？已填写的值会保留在记录里。"],
										values: [removing?.name ?? ""],
									})
								: `Delete “${removing?.name ?? ""}”? Saved values stay on records.`}
						</DialogDescription>
					</DialogHeader>
					{remove.isError && (
						<Alert>
							<AlertDescription>{remove.error.message}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={remove.isPending}
							onClick={() => setRemoving(null)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							variant="destructive"
							disabled={!manage || remove.isPending}
							onClick={() => {
								if (!removing) return;
								remove.mutate(
									{ id: removing.id, version: removing.version },
									{
										onSuccess: async () => {
											if (standalone && rows.length === 1 && page > 1)
												setPage(page - 1);
											setRemoving(null);
											await refresh();
										},
										onError: refresh,
									},
								);
							}}
						>
							{zh ? localizeUiText(language, "确认删除") : "Delete"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
