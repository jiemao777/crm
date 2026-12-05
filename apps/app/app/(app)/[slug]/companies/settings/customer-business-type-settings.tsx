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

type BusinessType =
	RouterOutputs["customerSettings"]["businessTypes"]["rows"][number];

export function CustomerBusinessTypeSettings() {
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
	const [editing, setEditing] = useState<BusinessType | "new" | null>(null);
	const [removing, setRemoving] = useState<BusinessType | null>(null);
	const [name, setName] = useState("");
	const [position, setPosition] = useState("0");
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
		...trpc.customerSettings.businessTypes.queryOptions({
			q,
			page,
			pageSize: 20,
		}),
		enabled: read,
	});
	const save = useMutation(
		trpc.customerSettings.saveBusinessType.mutationOptions(),
	);
	const remove = useMutation(
		trpc.customerSettings.deleteBusinessType.mutationOptions(),
	);
	const refresh = async () => {
		await client.invalidateQueries({
			queryKey: trpc.customerSettings.pathKey(),
		});
		await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
	};
	const submit = async (deleting: boolean) => {
		if (lock.current || !manage) return;
		if (
			deleting
				? !removing
				: !editing ||
					!name.trim() ||
					!/^\d+$/.test(position) ||
					Number(position) > 100000
		)
			return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			if (deleting && removing)
				await remove.mutateAsync({
					id: removing.id,
					version: removing.version,
				});
			else if (editing === "new")
				await save.mutateAsync({
					mode: "create",
					name: name.trim(),
					position: Number(position),
				});
			else if (editing)
				await save.mutateAsync({
					mode: "update",
					id: editing.id,
					version: editing.version,
					name: name.trim(),
					position: Number(position),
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
						? localizeUiText(language, "没有读取客户类型配置的权限")
						: "You cannot read business type settings."}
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
							setPosition("0");
							setError(null);
						}}
					>
						{zh
							? localizeUiText(language, "新增客户类型")
							: "Add business type"}
					</Button>
				}
			>
				<h2>{zh ? localizeUiText(language, "客户类型") : "Business types"}</h2>
				<p className="text-muted-foreground">
					{zh
						? localizeUiText(language, "线索和客户共用公司级客户类型。")
						: "Leads and customers share company business types."}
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
								? localizeUiText(language, "搜索客户类型")
								: "Search business types"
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
						? localizeUiText(language, "正在读取客户类型…")
						: "Loading business types…"}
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
									? localizeUiText(language, "客户类型")
									: "Business type",
							},
							{ header: zh ? localizeUiText(language, "排序") : "Order" },
							{
								align: "right",
								header: zh ? localizeUiText(language, "操作") : "Actions",
							},
						]}
					>
						{query.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>{row.name}</TableCell>
								<TableCell>{row.position}</TableCell>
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
												setPosition(String(row.position));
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
								<TableCell colSpan={3}>
									<SettingsEmpty>
										{zh
											? localizeUiText(language, "暂无客户类型")
											: "No business types"}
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
									? localizeUiText(language, "新增客户类型")
									: "Add business type"
								: zh
									? localizeUiText(language, "编辑客户类型")
									: "Edit business type"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, "名称最多32字，排序数字越小越靠前。")
								: "Names allow up to 32 characters. Lower order values appear first."}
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
									{zh ? localizeUiText(language, "客户类型名称") : "Name"}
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
								<FieldLabel htmlFor={`${id}-position`}>
									{zh ? localizeUiText(language, "排序") : "Order"}
								</FieldLabel>
								<Input
									id={`${id}-position`}
									type="number"
									min={0}
									max={100000}
									step={1}
									value={position}
									required
									disabled={working || !manage}
									onChange={(event) => setPosition(event.target.value)}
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
							disabled={
								working ||
								!manage ||
								!name.trim() ||
								!/^\d+$/.test(position) ||
								Number(position) > 100000
							}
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
								? localizeUiText(language, "删除客户类型")
								: "Delete business type"}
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
