"use client";

import { grantScopes } from "@crm/db/access-policy";
import {
	CUSTOMER_STAGE_COLORS,
	type CustomerStageColor,
} from "@crm/db/customer-fields";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { ColorPalette } from "@crm/ui/components/color-palette";
import { CustomerStageBadge } from "@crm/ui/components/customer-stage-badge";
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
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type Stage = RouterOutputs["customerSettings"]["stages"]["rows"][number];

export function CustomerStageSettings() {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [page, setPage] = useState(1);
	const [q, setQ] = useState("");
	const [search, setSearch] = useState("");
	const [editing, setEditing] = useState<Stage | "new" | null>(null);
	const [removing, setRemoving] = useState<Stage | null>(null);
	const [name, setName] = useState("");
	const [color, setColor] = useState<CustomerStageColor | null>("#000000");
	const [error, setError] = useState<string | null>(null);
	const [working, setWorking] = useState(false);
	const lock = useRef(false);
	const read = !access.pending && access.can("settings", "read");
	const manage =
		!!access.permission &&
		(access.permission.enabled
			? grantScopes(
					access.permission.grants,
					"settings",
					"manage_customer",
				).includes("all")
			: ["owner", "admin"].includes(access.permission.systemRole));
	const query = useQuery({
		...trpc.customerSettings.stages.queryOptions({
			q,
			page,
			pageSize: 20,
		}),
		enabled: read,
	});
	const save = useMutation(trpc.customerSettings.saveStage.mutationOptions());
	const remove = useMutation(
		trpc.customerSettings.deleteStage.mutationOptions(),
	);
	const refresh = async () => {
		await client.invalidateQueries({
			queryKey: trpc.customerSettings.pathKey(),
		});
		await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
	};
	const submit = async (deleting: boolean) => {
		if (lock.current || !manage) return;
		if (deleting ? !removing : !editing || !name.trim() || !color) return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			if (deleting && removing)
				await remove.mutateAsync({
					id: removing.id,
					version: removing.version,
				});
			else if (editing === "new" && color)
				await save.mutateAsync({
					mode: "create",
					name: name.trim(),
					color,
				});
			else if (editing && editing !== "new" && color)
				await save.mutateAsync({
					mode: "update",
					id: editing.id,
					version: editing.version,
					name: name.trim(),
					color,
				});
			await refresh();
			setEditing(null);
			setRemoving(null);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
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
					{zh
						? localizeUiText(language, "没有读取客户阶段配置的权限")
						: "You cannot read customer stage settings."}
				</AlertDescription>
			</Alert>
		);
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar
				actions={
					<Button
						disabled={!manage || working}
						onClick={(event) => {
							rememberTrigger(event.currentTarget);

							setEditing("new");
							setName("");
							setColor("#000000");
							setError(null);
						}}
					>
						{zh ? localizeUiText(language, "新增阶段") : "Add customer stage"}
					</Button>
				}
			>
				<h2>{zh ? localizeUiText(language, "客户阶段") : "Customer stages"}</h2>
				<p className="text-muted-foreground">
					{zh
						? localizeUiText(
								language,
								"按照业务进展阶段划分客户状态，帮助业务员针对性的跟进客户，提高成单率。",
							)
						: "Group customers by business progress to guide follow-up."}
				</p>
			</SettingsActionBar>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					setQ(search.trim());
					setPage(1);
				}}
			>
				<FieldGroup>
					<Input
						aria-label={
							zh
								? localizeUiText(language, "搜索客户阶段")
								: "Search customer stages"
						}
						maxLength={32}
						value={search}
						disabled={working}
						onChange={(event) => setSearch(event.target.value)}
					/>
					<Button type="submit" variant="outline" disabled={working}>
						{zh ? localizeUiText(language, "搜索") : "Search"}
					</Button>
				</FieldGroup>
			</form>
			{query.isPending && (
				<p>
					{zh
						? localizeUiText(language, "正在读取客户阶段…")
						: "Loading customer stages…"}
				</p>
			)}
			{query.isError && (
				<Alert>
					<AlertDescription>{query.error.message}</AlertDescription>
					<Button
						variant="outline"
						onClick={() => query.refetch()}
						disabled={query.isFetching}
					>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			)}
			{query.data && (
				<>
					<SimpleTable
						density="settings"
						columns={[
							{
								header: zh
									? localizeUiText(language, "客户阶段")
									: "Customer stage",
							},
							{
								align: "right",
								header: zh ? localizeUiText(language, "操作") : "Actions",
							},
						]}
					>
						{query.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>
									<CustomerStageBadge name={row.name} color={row.color} />
								</TableCell>
								<TableCell className="text-right">
									<SettingsRowActions>
										<Button
											variant="link"
											size="sm"
											disabled={!manage || working}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);

												setEditing(row);
												setName(row.name);
												setColor(
													CUSTOMER_STAGE_COLORS.find(
														(item) => item === row.color,
													) ?? null,
												);
												setError(null);
											}}
										>
											{zh ? localizeUiText(language, "编辑") : "Edit"}
										</Button>
										<Button
											variant="destructive-link"
											size="sm"
											disabled={!manage || working}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);

												setRemoving(row);
												setError(null);
											}}
										>
											{zh ? localizeUiText(language, "删除") : "Delete"}
										</Button>
									</SettingsRowActions>
								</TableCell>
							</SimpleTableRow>
						))}
						{!query.data.rows.length && (
							<SimpleTableRow>
								<TableCell colSpan={2}>
									<SettingsEmpty>
										{zh
											? localizeUiText(language, "暂无客户阶段")
											: "No customer stages"}
									</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						)}
					</SimpleTable>

					<SettingsActionBar
						actions={
							<>
								<Button
									variant="outline"
									disabled={working || page <= 1}
									onClick={() => setPage(page - 1)}
								>
									{zh ? localizeUiText(language, "上一页") : "Previous"}
								</Button>
								<span>
									{page} / {Math.max(1, Math.ceil(query.data.total / 20))}
								</span>
								<Button
									variant="outline"
									disabled={working || page * 20 >= query.data.total}
									onClick={() => setPage(page + 1)}
								>
									{zh ? localizeUiText(language, "下一页") : "Next"}
								</Button>
							</>
						}
					/>
				</>
			)}
			<Dialog
				open={editing !== null}
				onOpenChange={(open) => {
					if (!open && !working) setEditing(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{editing === "new"
								? zh
									? localizeUiText(language, "新增阶段")
									: "Add customer stage"
								: zh
									? localizeUiText(language, "编辑阶段")
									: "Edit customer stage"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, "名称最多32字。")
								: "Names allow up to 32 characters."}
						</DialogDescription>
					</DialogHeader>
					<form
						id={`${id}-form`}
						onSubmit={(event) => {
							event.preventDefault();
							void submit(false);
						}}
					>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor={`${id}-name`}>
									{zh ? localizeUiText(language, "阶段名称") : "Name"}
								</FieldLabel>
								<Input
									id={`${id}-name`}
									value={name}
									maxLength={32}
									required
									disabled={working || !manage}
									onChange={(event) => setName(event.target.value)}
								/>
							</Field>
							<Field>
								<FieldLabel>
									{zh ? localizeUiText(language, "标签颜色") : "Label color"}
								</FieldLabel>
								<ColorPalette
									colors={CUSTOMER_STAGE_COLORS}
									value={color}
									onValueChange={(next) =>
										setColor(
											CUSTOMER_STAGE_COLORS.find((item) => item === next) ??
												null,
										)
									}
									label={
										zh ? localizeUiText(language, "标签颜色") : "Label color"
									}
									disabled={working || !manage}
								/>
							</Field>
						</FieldGroup>
					</form>
					{error && (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={working}
							onClick={() => setEditing(null)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							type="submit"
							form={`${id}-form`}
							disabled={working || !manage || !name.trim() || !color}
						>
							{working
								? zh
									? localizeUiText(language, "正在保存…")
									: "Saving…"
								: zh
									? localizeUiText(language, "确定")
									: "Save"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<Dialog
				open={removing !== null}
				onOpenChange={(open) => {
					if (!open && !working) setRemoving(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "删除客户阶段")
								: "Delete customer stage"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: ["确定删除“", "”？"],
										values: [removing?.name ?? ""],
									})
								: `Delete “${removing?.name ?? ""}”?`}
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
							disabled={working}
							onClick={() => setRemoving(null)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={working || !manage}
							onClick={() => void submit(true)}
						>
							{working
								? zh
									? localizeUiText(language, "正在删除…")
									: "Deleting…"
								: zh
									? localizeUiText(language, "删除")
									: "Delete"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	);
}
