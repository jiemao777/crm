"use client";

import { grantScopes } from "@crm/db/access-policy";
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
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsNotice,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ArrowDown,
	ArrowUp,
	ChevronDown,
	ChevronRight,
	Eye,
	EyeOff,
	GripVertical,
} from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { SourceForm } from "../../companies/settings/customer-source-settings";

type Source = RouterOutputs["customerSettings"]["sourceTree"][number];
type Editor = { source?: Source; parent?: Source };

export function SourceSettings() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const t = (zh: string, en: string) => localizeUiText(language, zh, en);
	const access = useAccess();
	const readable = access.can("settings", "read");
	const permission = access.permission;
	const manage =
		readable &&
		!!permission &&
		(permission.enabled
			? grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)
			: ["owner", "admin"].includes(permission.systemRole));
	const tree = useQuery({
		...trpc.customerSettings.sourceTree.queryOptions(),
		enabled: readable,
	});
	const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
	const [editor, setEditor] = useState<Editor | null>(null);
	const [removing, setRemoving] = useState<Source | null>(null);
	const [addingDefaults, setAddingDefaults] = useState(false);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const [sorting, setSorting] = useState(false);
	const [dragging, setDragging] = useState<{
		id: string;
		siblings: Source[];
	} | null>(null);
	const refresh = () =>
		client.invalidateQueries({ queryKey: trpc.customerSettings.pathKey() });
	const visibility = useMutation(
		trpc.customerSettings.saveSource.mutationOptions({ onSettled: refresh }),
	);
	const order = useMutation(
		trpc.customerSettings.reorderSources.mutationOptions({
			onSettled: refresh,
		}),
	);
	const remove = useMutation(
		trpc.customerSettings.deleteSource.mutationOptions({
			onSuccess: () => setRemoving(null),
			onSettled: refresh,
		}),
	);
	const addDefaults = useMutation(
		trpc.customerSettings.addOkkiSources.mutationOptions({
			onSuccess: () => setAddingDefaults(false),
			onSettled: refresh,
		}),
	);
	const busy =
		visibility.isPending ||
		order.isPending ||
		remove.isPending ||
		addDefaults.isPending;
	const ordering = sorting && manage;
	const rowsByParent = new Map<string | null, Source[]>();
	for (const source of tree.data ?? []) {
		const siblings = rowsByParent.get(source.parentId);
		if (siblings) siblings.push(source);
		else rowsByParent.set(source.parentId, [source]);
	}
	const error = visibility.error ?? order.error;
	function resetErrors() {
		visibility.reset();
		order.reset();
		remove.reset();
		addDefaults.reset();
	}
	function move(siblings: Source[], id: string, to: number) {
		if (!manage || busy || to < 0 || to >= siblings.length) return;
		const from = siblings.findIndex((item) => item.id === id);
		if (from < 0 || from === to) return;
		const rows = [...siblings];
		const [moved] = rows.splice(from, 1);
		if (!moved) return;
		rows.splice(to, 0, moved);
		resetErrors();
		order.mutate({
			parentId: moved.parentId,
			rows: rows.map(({ id, version }) => ({ id, version })),
		});
	}
	if (access.pending || (readable && tree.isPending))
		return <p role="status">{t("正在读取来源…", "Loading sources…")}</p>;
	if (!readable || tree.isError)
		return (
			<Alert>
				<AlertDescription>
					{tree.error?.message ?? access.reason}
				</AlertDescription>
				<Button
					size="sm"
					variant="outline"
					onClick={() => (readable ? tree.refetch() : access.retry())}
				>
					{t("重试", "Retry")}
				</Button>
			</Alert>
		);
	const roots = rowsByParent.get(null) ?? [];
	const displayed = roots.flatMap((root, index) => [
		{ source: root, parent: undefined, index },
		...(collapsed.has(root.id)
			? []
			: (rowsByParent.get(root.id) ?? []).map((source, index) => ({
					source,
					parent: root,
					index,
				}))),
	]);
	return (
		<div className="flex min-w-0 flex-col gap-3">
			<SettingsNotice>
				{t(
					"此处配置线索、客户和商机可选的来源。隐藏一级来源时，其子级也会从新记录的选项中隐藏。",
					"Configure source choices for leads, customers and deals. Hiding a parent also hides its children from new records.",
				)}
			</SettingsNotice>
			{manage && (
				<SettingsActionBar
					actions={
						<>
							{!ordering && (
								<Button
									variant="outline"
									size="sm"
									disabled={busy}
									onClick={(event) => {
										resetErrors();
										rememberTrigger(event.currentTarget);
										setAddingDefaults(true);
									}}
								>
									{t("添加 OKKI 预设", "Add OKKI presets")}
								</Button>
							)}
							<Button
								size="sm"
								variant="outline"
								aria-pressed={ordering}
								disabled={busy || (!ordering && !roots.length)}
								onClick={() => {
									resetErrors();
									setDragging(null);
									setSorting(!sorting);
								}}
							>
								{ordering
									? t("完成排序", "Finish sorting")
									: t("排序设置", "Sort sources")}
							</Button>
							{!ordering && (
								<Button
									disabled={busy}
									aria-haspopup="dialog"
									onClick={(event) => {
										rememberTrigger(event.currentTarget);
										setEditor({});
									}}
								>
									{t("添加一级来源", "Add top-level source")}
								</Button>
							)}
						</>
					}
				>
					{ordering && (
						<span className="text-sm text-muted-foreground">
							{t(
								"拖动同级来源或点击上下箭头，调整后立即保存。",
								"Drag siblings or use the arrows. Changes save immediately.",
							)}
						</span>
					)}
				</SettingsActionBar>
			)}
			<Dialog
				open={addingDefaults}
				onOpenChange={(open) => {
					if (!addDefaults.isPending) setAddingDefaults(open);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>{t("添加 OKKI 预设", "Add OKKI presets")}</DialogTitle>
						<DialogDescription>
							{t(
								"将缺少的一级和二级来源添加到当前目录。已有来源保留当前设置。",
								"Add missing top-level and nested sources to the catalog. Existing settings are preserved.",
							)}
						</DialogDescription>
					</DialogHeader>
					{addDefaults.error ? (
						<Alert variant="destructive">
							<AlertDescription>{addDefaults.error.message}</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={addDefaults.isPending}
							onClick={() => setAddingDefaults(false)}
						>
							{t("取消", "Cancel")}
						</Button>
						<Button
							disabled={addDefaults.isPending}
							onClick={() => addDefaults.mutate()}
						>
							{t("添加", "Add")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			{error && (
				<Alert variant="destructive">
					<AlertDescription>{error.message}</AlertDescription>
				</Alert>
			)}
			<SimpleTable
				density="settings"
				columns={[
					{ header: t("来源名称", "Source name") },
					{ header: t("显示/隐藏", "Visibility") },
					{ header: t("操作", "Actions"), align: "right" },
				]}
			>
				{!displayed.length && (
					<SimpleTableRow>
						<TableCell colSpan={3}>
							<SettingsEmpty>
								{t("没有来源配置", "No configured sources")}
							</SettingsEmpty>
						</TableCell>
					</SimpleTableRow>
				)}
				{displayed.map(({ source, parent, index }) => {
					const siblings = rowsByParent.get(source.parentId) ?? [];
					const hasChildren = rowsByParent.has(source.id);
					const expanded = !collapsed.has(source.id);
					const toggleLabel = source.enabled
						? t("隐藏", "Hide")
						: t("显示", "Show");
					const effective = source.enabled && (!parent || parent.enabled);
					const eye = effective ? <Eye /> : <EyeOff />;
					const visibilityText =
						parent && !parent.enabled
							? t("一级来源已隐藏", "Parent is hidden")
							: effective
								? t("已显示", "Visible")
								: t("已隐藏", "Hidden");
					return (
						<SimpleTableRow
							key={source.id}
							onDragOver={(e) => {
								if (
									ordering &&
									dragging?.siblings[0]?.parentId === source.parentId
								)
									e.preventDefault();
							}}
							onDrop={(e) => {
								if (
									!ordering ||
									!dragging ||
									dragging.siblings[0]?.parentId !== source.parentId
								)
									return;
								e.preventDefault();
								move(
									dragging.siblings,
									dragging.id,
									dragging.siblings.findIndex((row) => row.id === source.id),
								);
								setDragging(null);
							}}
						>
							<TableCell>
								<div
									className={
										parent
											? "flex items-center gap-1 pl-8"
											: "flex items-center gap-1"
									}
								>
									{ordering && (
										<span
											aria-hidden="true"
											className="cursor-grab text-muted-foreground"
											draggable={!busy}
											onDragStart={(e) => {
												e.dataTransfer.setData("text/plain", source.id);
												e.dataTransfer.effectAllowed = "move";
												setDragging({ id: source.id, siblings });
											}}
											onDragEnd={() => setDragging(null)}
										>
											<GripVertical className="size-4" />
										</span>
									)}
									{hasChildren && (
										<Button
											variant="ghost"
											size="icon-sm"
											aria-expanded={expanded}
											aria-label={`${expanded ? t("收起", "Collapse") : t("展开", "Expand")} ${source.name}`}
											onClick={() =>
												setCollapsed((current) => {
													const next = new Set(current);
													if (next.has(source.id)) next.delete(source.id);
													else next.add(source.id);
													return next;
												})
											}
										>
											{expanded ? <ChevronDown /> : <ChevronRight />}
										</Button>
									)}
									<span>{source.name}</span>
								</div>
							</TableCell>
							<TableCell>
								{manage && !ordering ? (
									<Button
										size="icon-sm"
										variant="ghost"
										disabled={busy || !!(parent && !parent.enabled)}
										aria-label={`${toggleLabel} ${source.name}`}
										aria-pressed={effective}
										title={visibilityText}
										onClick={() => {
											resetErrors();
											visibility.mutate({
												id: source.id,
												version: source.version,
												name: source.name,
												position: source.position,
												targets: source.targets,
												enabled: !source.enabled,
											});
										}}
									>
										{eye}
									</Button>
								) : (
									<span className="inline-flex items-center gap-1 text-sm [&>svg]:size-4">
										{eye}
										{visibilityText}
									</span>
								)}
							</TableCell>
							<TableCell className="text-right">
								{ordering ? (
									<div className="flex items-center justify-end gap-1">
										<Button
											size="icon-sm"
											variant="ghost"
											disabled={busy || index === 0}
											aria-label={`${t("上移", "Move up")} ${source.name}`}
											onClick={() => move(siblings, source.id, index - 1)}
										>
											<ArrowUp />
										</Button>
										<Button
											size="icon-sm"
											variant="ghost"
											disabled={busy || index === siblings.length - 1}
											aria-label={`${t("下移", "Move down")} ${source.name}`}
											onClick={() => move(siblings, source.id, index + 1)}
										>
											<ArrowDown />
										</Button>
									</div>
								) : (
									manage && (
										<SettingsRowActions>
											{!parent && (
												<Button
													size="sm"
													variant="link"
													disabled={busy}
													onClick={(event) => {
														rememberTrigger(event.currentTarget);
														setEditor({ parent: source });
													}}
												>
													{t("添加子级", "Add child")}
												</Button>
											)}
											<Button
												size="sm"
												variant="link"
												disabled={busy}
												onClick={(event) => {
													rememberTrigger(event.currentTarget);
													setEditor({ source, parent });
												}}
											>
												{t("编辑", "Edit")}
											</Button>
											<Button
												size="sm"
												variant="destructive-link"
												disabled={busy || hasChildren}
												onClick={(event) => {
													rememberTrigger(event.currentTarget);
													resetErrors();
													setRemoving(source);
												}}
											>
												{t("删除", "Delete")}
											</Button>
										</SettingsRowActions>
									)
								)}
							</TableCell>
						</SimpleTableRow>
					);
				})}
			</SimpleTable>
			<Dialog
				open={manage && !!editor}
				onOpenChange={(open) => {
					if (!open) setEditor(null);
				}}
			>
				{editor && (
					<DialogContent onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>
								{editor.source
									? t("编辑来源", "Edit source")
									: editor.parent
										? t("添加子级来源", "Add child source")
										: t("添加一级来源", "Add top-level source")}
							</DialogTitle>
							<DialogDescription>
								{editor.parent
									? `${t("一级来源", "Parent source")} · ${editor.parent.name}`
									: t(
											"停用的来源保留在已有记录中。",
											"Disabled sources remain on existing records.",
										)}
							</DialogDescription>
						</DialogHeader>
						<SourceForm
							source={editor.source ?? null}
							parent={editor.parent}
							manage={manage}
							initialPosition={Math.min(
								10000,
								((rowsByParent.get(editor.parent?.id ?? null) ?? []).at(-1)
									?.position ?? -1) + 1,
							)}
							refresh={refresh}
							saved={async () => {
								if (editor.parent) {
									const id = editor.parent.id;
									setCollapsed((current) => {
										const next = new Set(current);
										next.delete(id);
										return next;
									});
								}
								setEditor(null);
								await refresh();
							}}
						/>
					</DialogContent>
				)}
			</Dialog>
			<Dialog
				open={manage && !!removing}
				onOpenChange={(open) => {
					if (!open && !remove.isPending) setRemoving(null);
				}}
			>
				{removing && (
					<DialogContent onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>{t("删除来源", "Delete source")}</DialogTitle>
							<DialogDescription>
								{t("确认删除来源", "Delete this source")}「{removing.name}」？
							</DialogDescription>
						</DialogHeader>
						{remove.error && (
							<Alert variant="destructive">
								<AlertDescription>{remove.error.message}</AlertDescription>
							</Alert>
						)}
						<DialogFooter>
							<Button
								variant="outline"
								disabled={remove.isPending}
								onClick={() => setRemoving(null)}
							>
								{t("取消", "Cancel")}
							</Button>
							<Button
								variant="destructive"
								disabled={!manage || remove.isPending}
								onClick={() =>
									remove.mutate({ id: removing.id, version: removing.version })
								}
							>
								{t("确认删除", "Delete")}
							</Button>
						</DialogFooter>
					</DialogContent>
				)}
			</Dialog>
		</div>
	);
}
