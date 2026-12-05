"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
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
	FieldLegend,
	FieldSet,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type Source = RouterOutputs["customerSettings"]["sources"]["rows"][number];
type Target = Source["targets"][number];

export function CustomerSourceSettings() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const access = useAccess();
	const [draft, setDraft] = useState("");
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const [editing, setEditing] = useState<Source | "new" | null>(null);
	const [removing, setRemoving] = useState<Source | null>(null);
	const sources = useQuery({
		...trpc.customerSettings.sources.queryOptions({ q, page, pageSize: 50 }),
		enabled: !access.pending && access.can("settings", "read"),
	});
	const manage =
		!!access.permission &&
		(access.permission.enabled
			? grantScopes(
					access.permission.grants,
					"settings",
					"manage_customer",
				).includes("all")
			: ["admin", "owner"].includes(access.permission.systemRole));
	const refresh = () =>
		client.invalidateQueries({ queryKey: trpc.customerSettings.pathKey() });
	const remove = useMutation(
		trpc.customerSettings.deleteSource.mutationOptions({
			onSuccess: async () => {
				setRemoving(null);
				await refresh();
			},
			onError: refresh,
		}),
	);
	const label = (target: Target) =>
		target === "LEAD"
			? zh
				? localizeUiText(language, "线索")
				: "Leads"
			: target === "CUSTOMER"
				? zh
					? localizeUiText(language, "客户")
					: "Customers"
				: zh
					? localizeUiText(language, "商机")
					: "Deals";
	if (access.pending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取来源权限…")
					: "Loading permissions…"}
			</p>
		);
	if (!access.can("settings", "read"))
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "当前角色没有读取来源配置的权限")
						: "You cannot read source settings."}
				</AlertDescription>
			</Alert>
		);
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh ? localizeUiText(language, "来源设置") : "Source settings"}
				</CardTitle>
				{manage && (
					<Button onClick={() => setEditing("new")}>
						{zh ? localizeUiText(language, "添加来源") : "Add source"}
					</Button>
				)}
			</CardHeader>
			<CardContent>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						setQ(draft.trim());
						setPage(1);
					}}
				>
					<FieldGroup>
						<Input
							aria-label={
								zh ? localizeUiText(language, "搜索来源") : "Search sources"
							}
							value={draft}
							maxLength={100}
							onChange={(event) => setDraft(event.target.value)}
						/>
						<Button type="submit" variant="outline">
							{zh ? localizeUiText(language, "搜索") : "Search"}
						</Button>
					</FieldGroup>
				</form>
				{sources.isPending ? (
					<p>
						{zh
							? localizeUiText(language, "正在读取来源…")
							: "Loading sources…"}
					</p>
				) : sources.isError ? (
					<Alert>
						<AlertDescription>{sources.error.message}</AlertDescription>
						<Button variant="outline" onClick={() => sources.refetch()}>
							{zh ? localizeUiText(language, "重试") : "Retry"}
						</Button>
					</Alert>
				) : (
					<>
						<SimpleTable
							columns={[
								{ header: zh ? localizeUiText(language, "来源名称") : "Name" },
								{
									header: zh
										? localizeUiText(language, "适用范围")
										: "Applies to",
								},
								{ header: zh ? localizeUiText(language, "状态") : "Status" },
								{ header: zh ? localizeUiText(language, "排序") : "Order" },
								{ header: zh ? localizeUiText(language, "操作") : "Actions" },
							]}
						>
							{sources.data.rows.length === 0 && (
								<SimpleTableRow>
									<TableCell colSpan={5}>
										{zh
											? localizeUiText(language, "没有来源配置")
											: "No sources"}
									</TableCell>
								</SimpleTableRow>
							)}
							{sources.data.rows.map((source) => (
								<SimpleTableRow key={source.id}>
									<TableCell>{source.name}</TableCell>
									<TableCell>{source.targets.map(label).join(" / ")}</TableCell>
									<TableCell>
										{source.enabled
											? zh
												? localizeUiText(language, "启用")
												: "Enabled"
											: zh
												? localizeUiText(language, "停用")
												: "Disabled"}
									</TableCell>
									<TableCell>{source.position}</TableCell>
									<TableCell>
										{manage && (
											<>
												<Button
													variant="ghost"
													onClick={() => setEditing(source)}
												>
													{zh ? localizeUiText(language, "编辑") : "Edit"}
												</Button>
												<Button
													variant="ghost"
													onClick={() => {
														remove.reset();
														setRemoving(source);
													}}
												>
													{zh ? localizeUiText(language, "删除") : "Delete"}
												</Button>
											</>
										)}
									</TableCell>
								</SimpleTableRow>
							))}
						</SimpleTable>
						<p>
							{zh
								? localizeUiText(language, {
										parts: ["共 ", " 项"],
										values: [sources.data.total],
									})
								: `${sources.data.total} sources`}
						</p>
						<Button
							variant="outline"
							disabled={page === 1}
							onClick={() => setPage(page - 1)}
						>
							{zh ? localizeUiText(language, "上一页") : "Previous"}
						</Button>
						<Button
							variant="outline"
							disabled={page * 50 >= sources.data.total}
							onClick={() => setPage(page + 1)}
						>
							{zh ? localizeUiText(language, "下一页") : "Next"}
						</Button>
					</>
				)}
				<Dialog
					open={editing !== null}
					onOpenChange={(open) => {
						if (!open) setEditing(null);
					}}
				>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>
								{zh
									? localizeUiText(language, "来源配置")
									: "Source configuration"}
							</DialogTitle>
							<DialogDescription>
								{zh
									? localizeUiText(
											language,
											"停用后不再提供为新记录选项，保留已有来源值。",
										)
									: "Disabled sources keep their existing values and stop appearing for new records."}
							</DialogDescription>
						</DialogHeader>
						{editing && (
							<SourceForm
								key={
									editing === "new" ? "new" : `${editing.id}:${editing.version}`
								}
								source={editing === "new" ? null : editing}
								manage={manage}
								refresh={refresh}
								saved={async () => {
									setEditing(null);
									await refresh();
								}}
							/>
						)}
					</DialogContent>
				</Dialog>
				<Dialog
					open={removing !== null}
					onOpenChange={(open) => {
						if (!open) setRemoving(null);
					}}
				>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>
								{zh ? localizeUiText(language, "删除来源") : "Delete source"}
							</DialogTitle>
							<DialogDescription>
								{zh
									? localizeUiText(language, {
											parts: ["确认删除「", "」？已被客户使用的来源请停用。"],
											values: [removing?.name ?? ""],
										})
									: `Delete “${removing?.name ?? ""}”? Disable sources used by customers.`}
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
									if (removing)
										remove.mutate({
											id: removing.id,
											version: removing.version,
										});
								}}
							>
								{zh ? localizeUiText(language, "确认删除") : "Delete"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			</CardContent>
		</Card>
	);
}

export function SourceForm({
	source,
	parent,
	initialPosition = 0,
	manage,
	refresh,
	saved,
}: {
	source: Source | null;
	parent?: Source;
	initialPosition?: number;
	manage: boolean;
	refresh: () => Promise<void>;
	saved: () => Promise<void>;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [name, setName] = useState(source?.name ?? "");
	const [position, setPosition] = useState(
		String(source?.position ?? initialPosition),
	);
	const [enabled, setEnabled] = useState(source?.enabled ?? true);
	const [targets, setTargets] = useState<Target[]>(() =>
		source
			? source.targets.filter(
					(target) => !parent || parent.targets.includes(target),
				)
			: (parent?.targets ?? []),
	);
	const missingTargets = targets.length === 0;
	const save = useMutation(
		trpc.customerSettings.saveSource.mutationOptions({
			onSuccess: saved,
			onError: refresh,
		}),
	);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (manage && !save.isPending && name.trim() && !missingTargets)
					save.mutate({
						id: source?.id,
						parent:
							!source && parent
								? { id: parent.id, version: parent.version }
								: undefined,
						version: source?.version ?? 0,
						name,
						position: Number(position),
						enabled,
						targets,
					});
			}}
		>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={`${id}-name`}>
						{zh ? localizeUiText(language, "来源名称") : "Source name"}
					</FieldLabel>
					<Input
						id={`${id}-name`}
						value={name}
						required
						maxLength={100}
						onChange={(event) => setName(event.target.value)}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${id}-position`}>
						{zh ? localizeUiText(language, "排序") : "Order"}
					</FieldLabel>
					<Input
						id={`${id}-position`}
						type="number"
						min={0}
						max={10000}
						step={1}
						required
						value={position}
						onChange={(event) => setPosition(event.target.value)}
					/>
				</Field>
				<FieldSet className="gap-2" aria-describedby={`${id}-targets-hint`}>
					<FieldLegend variant="label">
						{localizeUiText(language, "适用范围", "Applies to")}{" "}
						<span className="text-destructive">*</span>
					</FieldLegend>
					{(["LEAD", "CUSTOMER", "DEAL"] as const)
						.filter((target) => !parent || parent.targets.includes(target))
						.map((target) => (
							<Field key={target} orientation="horizontal">
								<Checkbox
									id={`${id}-${target}`}
									checked={targets.includes(target)}
									onCheckedChange={(checked) =>
										setTargets(
											checked === true
												? [
														...targets.filter((value) => value !== target),
														target,
													]
												: targets.filter((value) => value !== target),
										)
									}
								/>
								<FieldLabel htmlFor={`${id}-${target}`}>
									{target === "LEAD"
										? zh
											? localizeUiText(language, "线索")
											: "Leads"
										: target === "CUSTOMER"
											? zh
												? localizeUiText(language, "客户")
												: "Customers"
											: zh
												? localizeUiText(language, "商机")
												: "Deals"}
								</FieldLabel>
							</Field>
						))}
					<FieldDescription id={`${id}-targets-hint`}>
						{missingTargets
							? localizeUiText(
									language,
									"请至少选择一个适用范围。",
									"Select at least one record type.",
								)
							: localizeUiText(
									language,
									"此来源会出现在已勾选类型的来源选项中。",
									"This source appears as an option on the selected record types.",
								)}
					</FieldDescription>
				</FieldSet>
				<Field orientation="horizontal">
					<Checkbox
						id={`${id}-enabled`}
						checked={enabled}
						onCheckedChange={(checked) => setEnabled(checked === true)}
					/>
					<FieldLabel htmlFor={`${id}-enabled`}>
						{zh ? localizeUiText(language, "启用来源") : "Enable source"}
					</FieldLabel>
				</Field>
				{save.isError && (
					<Alert>
						<AlertDescription>
							{save.error.message}{" "}
							{zh
								? localizeUiText(
										language,
										"输入已保留；若配置已变更，请关闭窗口后重新打开最新记录。",
									)
								: "Your input is kept. Reopen the latest record if it changed."}
						</AlertDescription>
					</Alert>
				)}
				<DialogFooter>
					<Button
						type="submit"
						aria-describedby={missingTargets ? `${id}-targets-hint` : undefined}
						disabled={
							!manage || save.isPending || !name.trim() || missingTargets
						}
					>
						{zh ? localizeUiText(language, "保存") : "Save"}
					</Button>
				</DialogFooter>
			</FieldGroup>
		</form>
	);
}
