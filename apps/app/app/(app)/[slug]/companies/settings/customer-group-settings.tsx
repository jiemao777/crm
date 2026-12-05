"use client";

import { grantScopes } from "@crm/db/access-policy";
import { customerGroupParentError } from "@crm/db/customer-group-tree";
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
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type Group = RouterOutputs["customerSettings"]["groups"][number];

export function CustomerGroupSettings() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const { permission, pending, can } = useAccess();
	const groups = useQuery({
		...trpc.customerSettings.groups.queryOptions(),
		enabled: !pending && can("settings", "read"),
	});
	const manage =
		!!permission &&
		(permission.enabled
			? grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)
			: ["owner", "admin"].includes(permission.systemRole));
	const [editing, setEditing] = useState<Group | "new" | null>(null);
	const [removing, setRemoving] = useState<Group | null>(null);
	const dialogTrigger = useRef<HTMLButtonElement>(null);
	function returnFocus(event: Event) {
		const trigger = dialogTrigger.current;
		dialogTrigger.current = null;
		if (!trigger?.isConnected) return;
		event.preventDefault();
		trigger.focus();
	}
	const refresh = async () => {
		await Promise.all([
			client.invalidateQueries({ queryKey: trpc.customerSettings.pathKey() }),
			client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
		]);
	};
	const remove = useMutation(
		trpc.customerSettings.deleteGroup.mutationOptions({
			onSuccess: async () => {
				setRemoving(null);
				await refresh();
				toast.success(
					zh ? localizeUiText(language, "分组已删除") : "Group deleted",
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	if (
		pending ||
		(groups.isPending && !groups.isError && can("settings", "read"))
	)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取客户设置…")
					: "Loading customer settings…"}
			</p>
		);
	if (!can("settings", "read"))
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "当前角色没有读取客户配置的权限")
						: "You cannot read customer settings."}
				</AlertDescription>
			</Alert>
		);
	return (
		<div className="grid min-w-0 gap-4">
			<SettingsActionBar
				actions={
					manage && (
						<Button
							onClick={(event) => {
								dialogTrigger.current = event.currentTarget;
								setEditing("new");
							}}
						>
							{zh ? localizeUiText(language, "添加分组") : "Add group"}
						</Button>
					)
				}
			>
				<h2>
					{zh
						? localizeUiText(language, "客户设置 · 分组设置")
						: "Customer settings · Groups"}
				</h2>
			</SettingsActionBar>
			{groups.isError ? (
				<Alert>
					<AlertDescription>{groups.error.message}</AlertDescription>
					<Button variant="outline" onClick={() => groups.refetch()}>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			) : (
				<SimpleTable
					density="settings"
					columns={[
						{
							header: zh ? localizeUiText(language, "分组名称") : "Group name",
						},
						{
							header: zh
								? localizeUiText(language, "上级分组")
								: "Parent group",
						},
						{ header: zh ? localizeUiText(language, "排序") : "Order" },
						{
							header: zh ? localizeUiText(language, "操作") : "Actions",
							align: "right",
						},
					]}
				>
					{(groups.data ?? []).map((group) => (
						<SimpleTableRow key={group.id}>
							<TableCell>{group.name}</TableCell>
							<TableCell>
								{groups.data?.find((parent) => parent.id === group.parentId)
									?.name ?? "—"}
							</TableCell>
							<TableCell>{group.position}</TableCell>
							<TableCell className="text-right">
								{manage && (
									<SettingsRowActions>
										<Button
											variant="link"
											size="sm"
											onClick={(event) => {
												dialogTrigger.current = event.currentTarget;
												setEditing(group);
											}}
										>
											{zh ? localizeUiText(language, "编辑") : "Edit"}
										</Button>
										<Button
											variant="destructive-link"
											size="sm"
											onClick={(event) => {
												dialogTrigger.current = event.currentTarget;
												remove.reset();
												setRemoving(group);
											}}
										>
											{zh ? localizeUiText(language, "删除") : "Delete"}
										</Button>
									</SettingsRowActions>
								)}
							</TableCell>
						</SimpleTableRow>
					))}
					{groups.data?.length === 0 && (
						<SimpleTableRow>
							<TableCell colSpan={4}>
								<SettingsEmpty>
									{zh
										? localizeUiText(
												language,
												"尚未配置分组；现有客户显示为未分组",
											)
										: "No groups configured. Customers are ungrouped."}
								</SettingsEmpty>
							</TableCell>
						</SimpleTableRow>
					)}
				</SimpleTable>
			)}
			<Dialog
				open={editing !== null}
				onOpenChange={(open) => {
					if (!open) setEditing(null);
				}}
			>
				<DialogContent onCloseAutoFocus={returnFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "编辑客户分组")
								: "Edit customer group"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(
										language,
										"设置分组名称、上级及显示顺序，最多支持两级子分组",
									)
								: "Set the name, parent and display order. Up to two child levels are supported."}
						</DialogDescription>
					</DialogHeader>
					{editing && (
						<GroupForm
							key={
								editing === "new" ? "new" : `${editing.id}:${editing.version}`
							}
							group={editing === "new" ? undefined : editing}
							groups={groups.data ?? []}
							disabled={!manage}
							onRefresh={refresh}
							onReload={() => {
								if (editing && editing !== "new")
									setEditing(
										groups.data?.find((group) => group.id === editing.id) ??
											null,
									);
							}}
							onSaved={async () => {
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
					if (!open && !remove.isPending) setRemoving(null);
				}}
			>
				<DialogContent onCloseAutoFocus={returnFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh ? localizeUiText(language, "删除分组") : "Delete group"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, "有子分组或客户关联的分组无法删除。")
								: "A group with children or customers cannot be deleted."}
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
							{zh ? localizeUiText(language, "删除") : "Delete"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}

function GroupForm({
	group,
	groups,
	disabled,
	onSaved,
	onRefresh,
	onReload,
}: {
	group?: Group;
	groups: Group[];
	disabled: boolean;
	onSaved: () => Promise<void>;
	onRefresh: () => Promise<void>;
	onReload: () => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const nameId = useId();
	const orderId = useId();
	const parentId = useId();
	const [name, setName] = useState(group?.name ?? "");
	const [parent, setParent] = useState(group?.parentId ?? "root");
	const [position, setPosition] = useState(String(group?.position ?? 0));
	const save = useMutation(
		trpc.customerSettings.saveGroup.mutationOptions({
			onError: onRefresh,
			onSuccess: async () => {
				await onSaved();
				toast.success(
					zh ? localizeUiText(language, "分组已保存") : "Group saved",
				);
			},
		}),
	);
	const parentAllowed = (parentId: string | null) =>
		!customerGroupParentError(groups, group?.id, parentId);
	const validParent = parentAllowed(parent === "root" ? null : parent);
	const order = Number(position);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (!disabled && !save.isPending && validParent)
					save.mutate({
						id: group?.id,
						version: group?.version ?? 0,
						name,
						parentId: parent === "root" ? null : parent,
						position: order,
					});
			}}
		>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={nameId}>
						{zh ? localizeUiText(language, "分组名称") : "Group name"}
					</FieldLabel>
					<Input
						id={nameId}
						value={name}
						onChange={(event) => setName(event.target.value)}
						maxLength={100}
						required
						disabled={disabled || save.isPending}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={parentId}>
						{zh ? localizeUiText(language, "上级分组") : "Parent group"}
					</FieldLabel>
					<Select
						value={parent}
						onValueChange={setParent}
						disabled={disabled || save.isPending}
					>
						<SelectTrigger id={parentId}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="root" disabled={!parentAllowed(null)}>
								{zh ? localizeUiText(language, "一级分组") : "Root group"}
							</SelectItem>
							{groups
								.filter(
									(candidate) =>
										parentAllowed(candidate.id) || candidate.id === parent,
								)
								.map((candidate) => (
									<SelectItem
										key={candidate.id}
										value={candidate.id}
										disabled={!parentAllowed(candidate.id)}
									>
										{candidate.name}
									</SelectItem>
								))}
						</SelectContent>
					</Select>
				</Field>
				<Field>
					<FieldLabel htmlFor={orderId}>
						{zh ? localizeUiText(language, "显示顺序") : "Display order"}
					</FieldLabel>
					<Input
						id={orderId}
						type="number"
						min={0}
						max={10000}
						step={1}
						value={position}
						onChange={(event) => setPosition(event.target.value)}
						required
						disabled={disabled || save.isPending}
					/>
				</Field>
				{save.isError && (
					<Alert>
						<AlertDescription>{save.error.message}</AlertDescription>
						{group && (
							<Button type="button" variant="outline" onClick={onReload}>
								{zh
									? localizeUiText(language, "重新加载当前分组")
									: "Reload current group"}
							</Button>
						)}
					</Alert>
				)}
				<Button
					type="submit"
					disabled={
						disabled ||
						save.isPending ||
						!validParent ||
						!name.trim() ||
						!Number.isInteger(order) ||
						order < 0 ||
						order > 10000
					}
				>
					{zh ? localizeUiText(language, "保存") : "Save"}
				</Button>
			</FieldGroup>
		</form>
	);
}
