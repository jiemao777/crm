"use client";

import { grantScopes } from "@crm/db/access-policy";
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
import { Switch } from "@crm/ui/components/switch";
import { TableCell } from "@crm/ui/components/table";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { CustomerPoolOwnershipReviews } from "./customer-pool-ownership-reviews";

type PoolData = RouterOutputs["customerPoolOrganizations"]["settings"];
type PoolGroup = PoolData["groups"][number];
type Members = RouterOutputs["customerPoolOrganizations"]["members"];

export function CustomerPoolOrganizations() {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const access = useAccess();
	const read = !access.pending && access.can("settings", "read");
	const manage =
		!!access.permission &&
		(access.permission.enabled
			? grantScopes(
					access.permission.grants,
					"settings",
					"manage_pool_groups",
				).includes("all")
			: access.can("settings", "manage_pool_groups"));
	const manageDuplicate =
		!!access.permission &&
		(access.permission.enabled
			? grantScopes(
					access.permission.grants,
					"settings",
					"manage_duplicate",
				).includes("all")
			: access.can("settings", "manage"));
	const data = useQuery({
		...trpc.customerPoolOrganizations.settings.queryOptions(),
		enabled: read,
		refetchInterval: 15000,
	});
	const members = useQuery({
		...trpc.customerPoolOrganizations.members.queryOptions(),
		enabled: read,
		refetchInterval: 15000,
	});
	const [editing, setEditing] = useState<{
		group: PoolGroup | null;
		settingsVersion: number;
	} | null>(null);
	const [removing, setRemoving] = useState<{
		group: PoolGroup;
		settingsVersion: number;
	} | null>(null);
	const [busy, setBusy] = useState(false);
	const removeLock = useRef(false);
	const remove = useMutation(
		trpc.customerPoolOrganizations.delete.mutationOptions(),
	);
	async function refresh() {
		await client.invalidateQueries({
			queryKey: trpc.customerPoolOrganizations.pathKey(),
		});
	}
	async function confirmDelete() {
		if (!removing || !manage || removeLock.current) return;
		removeLock.current = true;
		try {
			await remove.mutateAsync({
				id: removing.group.id,
				version: removing.group.version,
				settingsVersion: removing.settingsVersion,
			});
			setRemoving(null);
			await refresh();
		} catch {
		} finally {
			removeLock.current = false;
		}
	}
	if (access.pending || (read && data.isPending))
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取公海分组…")
					: "Loading pool groups…"}
			</p>
		);
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "没有读取公海分组的权限")
						: "You cannot read pool groups."}
				</AlertDescription>
			</Alert>
		);
	if (data.isError || !data.data)
		return (
			<Alert>
				<AlertDescription>
					{data.error?.message ??
						(zh
							? localizeUiText(language, "无法读取公海分组")
							: "Could not load pool groups.")}
				</AlertDescription>
				<Button variant="outline" onClick={() => void data.refetch()}>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	const names = new Map(
		(members.data ?? []).map((member) => [member.id, member.name]),
	);
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar>
				<h2>{zh ? localizeUiText(language, "公海分组") : "Pool groups"}</h2>
			</SettingsActionBar>
			<PoolConfiguration
				key={data.data.settings.version}
				data={data.data}
				manage={manage}
				onSaved={refresh}
			/>
			<PoolOwnershipInspection
				settingsVersion={data.data.settings.version}
				enabled={data.data.settings.enabled}
			/>
			<PoolOwnershipRebuild
				settings={data.data.settings}
				manage={manage}
				onSaved={refresh}
			/>
			<PoolDuplicateScope
				settings={data.data.settings}
				manage={manageDuplicate}
				onSaved={refresh}
			/>
			<CustomerPoolOwnershipReviews
				data={data.data}
				manage={manage}
				onSaved={refresh}
			/>
			{members.isError ? (
				<Alert>
					<AlertDescription>{members.error.message}</AlertDescription>
					<Button variant="outline" onClick={() => void members.refetch()}>
						{zh ? localizeUiText(language, "重试成员列表") : "Retry members"}
					</Button>
				</Alert>
			) : null}
			<SettingsActionBar
				actions={
					<Button
						disabled={!manage || busy || members.isPending || members.isError}
						onClick={(event) => {
							rememberTrigger(event.currentTarget);
							setEditing({
								group: null,
								settingsVersion: data.data.settings.version,
							});
						}}
					>
						{zh ? localizeUiText(language, "添加公海分组") : "Add pool group"}
					</Button>
				}
			/>
			<SimpleTable
				density="settings"
				columns={[
					{
						header: zh ? localizeUiText(language, "分组名称") : "Group name",
					},
					{ header: zh ? localizeUiText(language, "成员") : "Members" },
					{ header: zh ? localizeUiText(language, "客户数") : "Customers" },
					{
						align: "right",
						header: zh ? localizeUiText(language, "操作") : "Actions",
					},
				]}
			>
				{data.data.groups.map((group) => (
					<SimpleTableRow key={group.id}>
						<TableCell>
							{group.name}
							{data.data.settings.defaultGroupId === group.id
								? zh
									? localizeUiText(language, "（默认）")
									: " (default)"
								: ""}
						</TableCell>
						<TableCell>
							{group.members
								.map(
									(member) =>
										names.get(member.userId) ??
										(zh
											? localizeUiText(language, "已停用或不在候选中")
											: "Inactive or unavailable"),
								)
								.join(zh ? "、" : ", ") || "—"}
						</TableCell>
						<TableCell>{group._count.companies}</TableCell>
						<TableCell className="text-right">
							<SettingsRowActions>
								<Button
									variant="link"
									size="sm"
									disabled={
										!manage || busy || members.isPending || members.isError
									}
									onClick={(event) => {
										rememberTrigger(event.currentTarget);
										setEditing({
											group,
											settingsVersion: data.data.settings.version,
										});
									}}
								>
									{zh ? localizeUiText(language, "编辑") : "Edit"}
								</Button>
								<Button
									variant="destructive-link"
									size="sm"
									disabled={
										!manage ||
										busy ||
										group._count.companies > 0 ||
										data.data.settings.defaultGroupId === group.id
									}
									onClick={(event) => {
										rememberTrigger(event.currentTarget);

										remove.reset();
										setRemoving({
											group,
											settingsVersion: data.data.settings.version,
										});
									}}
								>
									{zh ? localizeUiText(language, "删除") : "Delete"}
								</Button>
							</SettingsRowActions>
						</TableCell>
					</SimpleTableRow>
				))}
				{data.data.groups.length === 0 ? (
					<SimpleTableRow>
						<TableCell colSpan={4}>
							<SettingsEmpty>
								{zh
									? localizeUiText(language, "尚未配置公海分组")
									: "No pool groups configured."}
							</SettingsEmpty>
						</TableCell>
					</SimpleTableRow>
				) : null}
			</SimpleTable>
			{editing && manage && members.data && !members.isError ? (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open && !busy) setEditing(null);
					}}
				>
					<DialogContent onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>
								{editing.group
									? zh
										? localizeUiText(language, "编辑公海分组")
										: "Edit pool group"
									: zh
										? localizeUiText(language, "添加公海分组")
										: "Add pool group"}
							</DialogTitle>
							<DialogDescription>
								{zh
									? localizeUiText(
											language,
											"选择当前工作区成员；同一成员可加入多个公海分组。",
										)
									: "Select workspace members. A member can belong to several pool groups."}
							</DialogDescription>
						</DialogHeader>
						<PoolGroupEditor
							key={editing.group?.id ?? "new"}
							group={editing.group}
							settingsVersion={editing.settingsVersion}
							members={members.data}
							onBusy={setBusy}
							onCancel={() => setEditing(null)}
							onSaved={async () => {
								setEditing(null);
								await refresh();
							}}
						/>
					</DialogContent>
				</Dialog>
			) : null}
			<Dialog
				open={!!removing && manage}
				onOpenChange={(open) => {
					if (!open && !remove.isPending) setRemoving(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "删除公海分组")
								: "Delete pool group"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: ["确认删除“", "”？组内成员归组关系也会移除。"],
										values: [removing?.group.name ?? ""],
									})
								: `Delete “${removing?.group.name ?? ""}” and its member assignments?`}
						</DialogDescription>
					</DialogHeader>
					{remove.isError ? (
						<Alert>
							<AlertDescription>{remove.error.message}</AlertDescription>
						</Alert>
					) : null}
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
							onClick={() => void confirmDelete()}
						>
							{zh ? localizeUiText(language, "确认删除") : "Confirm delete"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	);
}

function PoolDuplicateScope({
	settings,
	manage,
	onSaved,
}: {
	settings: PoolData["settings"];
	manage: boolean;
	onSaved: () => Promise<void>;
}) {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [confirmation, setConfirmation] = useState<{
		scope: "COMPANY" | "POOL_GROUP";
		settingsVersion: number;
	} | null>(null);
	const lock = useRef(false);
	const mutation = useMutation(
		trpc.customerPoolOrganizations.duplicateScope.mutationOptions(),
	);
	const groupActive = settings.activeDuplicateScope === "POOL_GROUP";
	const title = groupActive
		? zh
			? localizeUiText(language, "恢复全公司判重")
			: "Restore company-wide duplicate checking"
		: zh
			? localizeUiText(language, "立即生效判重规则")
			: "Activate pool group duplicate checking";
	async function submit() {
		if (!confirmation || !manage || lock.current) return;
		lock.current = true;
		try {
			await mutation.mutateAsync(confirmation);
			setConfirmation(null);
			await onSaved();
		} catch {
		} finally {
			lock.current = false;
		}
	}
	return (
		<>
			{groupActive || settings.requestedDuplicateScope === "POOL_GROUP" ? (
				<Button
					disabled={!manage || mutation.isPending}
					onClick={(event) => {
						rememberTrigger(event.currentTarget);

						mutation.reset();
						setConfirmation({
							scope: groupActive ? "COMPANY" : "POOL_GROUP",
							settingsVersion: settings.version,
						});
					}}
				>
					{title}
				</Button>
			) : null}
			<Dialog
				open={!!confirmation && manage}
				onOpenChange={(open) => {
					if (!open && !mutation.isPending) setConfirmation(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{confirmation?.scope === "COMPANY"
								? zh
									? localizeUiText(language, "恢复全公司判重")
									: "Restore company-wide duplicate checking"
								: zh
									? localizeUiText(language, "立即生效判重规则")
									: "Activate pool group duplicate checking"}
						</DialogTitle>
						<DialogDescription>
							{confirmation?.scope === "COMPANY"
								? zh
									? localizeUiText(
											language,
											"后续判重恢复为全公司范围。公海组、客户归属和审核记录将保留。",
										)
									: "Subsequent duplicate checks use the company-wide scope. Pool groups, assignments and review records are retained."
								: zh
									? localizeUiText(
											language,
											"重新核查所有有效客户的公海组和跟进人。归属异常或待审核客户会阻止生效，处理完成后再试。",
										)
									: "Recheck all active customers' pool groups and followers. Ownership exceptions and pending reviews prevent activation; resolve them before retrying."}
						</DialogDescription>
					</DialogHeader>
					{mutation.error ? (
						<Alert>
							<AlertDescription>{mutation.error.message}</AlertDescription>
							<Button
								variant="outline"
								disabled={mutation.isPending}
								onClick={async () => {
									setConfirmation(null);
									await onSaved();
								}}
							>
								{zh
									? localizeUiText(language, "返回并重新检查")
									: "Back and reload"}
							</Button>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={mutation.isPending}
							onClick={() => setConfirmation(null)}
						>
							{zh ? localizeUiText(language, "返回") : "Back"}
						</Button>
						<Button
							disabled={!manage || mutation.isPending}
							onClick={() => void submit()}
						>
							{mutation.isPending
								? zh
									? localizeUiText(language, "正在处理…")
									: "Processing…"
								: zh
									? localizeUiText(language, "确认")
									: "Confirm"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}

function PoolOwnershipRebuild({
	settings,
	manage,
	onSaved,
}: {
	settings: PoolData["settings"];
	manage: boolean;
	onSaved: () => Promise<void>;
}) {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [confirmation, setConfirmation] = useState<{
		action: "rebuild" | "cancel";
		settingsVersion: number;
	} | null>(null);
	const lock = useRef(false);
	const rebuild = useMutation(
		trpc.customerPoolOrganizations.ownershipRebuild.mutationOptions(),
	);
	const cancel = useMutation(
		trpc.customerPoolOrganizations.ownershipCancel.mutationOptions(),
	);
	const pending = rebuild.isPending || cancel.isPending;
	const result = rebuild.data;
	const error =
		confirmation?.action === "cancel" ? cancel.error : rebuild.error;
	async function submit() {
		if (!confirmation || !manage || lock.current) return;
		lock.current = true;
		try {
			const mutation = confirmation.action === "rebuild" ? rebuild : cancel;
			await mutation.mutateAsync({
				settingsVersion: confirmation.settingsVersion,
			});
			setConfirmation(null);
			await onSaved();
		} catch {
		} finally {
			lock.current = false;
		}
	}
	function open(action: "rebuild" | "cancel") {
		rebuild.reset();
		cancel.reset();
		setConfirmation({ action, settingsVersion: settings.version });
	}
	return (
		<>
			{settings.requestedDuplicateScope === "POOL_GROUP" ? (
				<p>
					{zh
						? localizeUiText(
								language,
								"已申请按公海分组判重，当前实际判重仍为全公司。",
							)
						: "Pool group duplicate checking is requested. Company-wide checking remains active."}
				</p>
			) : null}
			<Button
				variant="outline"
				disabled={
					!manage ||
					!settings.enabled ||
					settings.activeDuplicateScope !== "COMPANY" ||
					pending
				}
				onClick={(event) => {
					rememberTrigger(event.currentTarget);
					open("rebuild");
				}}
			>
				{zh
					? localizeUiText(language, "重建客户归属")
					: "Rebuild customer ownership"}
			</Button>
			{settings.requestedDuplicateScope === "POOL_GROUP" ? (
				<Button
					variant="outline"
					disabled={!manage || pending}
					onClick={(event) => {
						rememberTrigger(event.currentTarget);
						open("cancel");
					}}
				>
					{zh
						? localizeUiText(language, "取消分组判重申请")
						: "Cancel pool group duplicate request"}
				</Button>
			) : null}
			{result && result.settingsVersion === settings.version ? (
				<p>
					{zh
						? localizeUiText(language, {
								parts: ["已归组 ", " 个客户，", " 个客户需要审核。"],
								values: [result.assigned, result.review],
							})
						: `Assigned ${result.assigned} customers; ${result.review} need review.`}
				</p>
			) : null}
			<Dialog
				open={!!confirmation && manage}
				onOpenChange={(value) => {
					if (!value && !pending) setConfirmation(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{confirmation?.action === "cancel"
								? zh
									? localizeUiText(language, "取消分组判重申请")
									: "Cancel pool group duplicate request"
								: zh
									? localizeUiText(language, "重建客户归属")
									: "Rebuild customer ownership"}
						</DialogTitle>
						<DialogDescription>
							{confirmation?.action === "cancel"
								? zh
									? localizeUiText(
											language,
											"取消待处理的判重申请，保留已分配的公海组和审核记录。",
										)
									: "Cancel the pending duplicate scope request and keep existing assignments and review records."
								: zh
									? localizeUiText(
											language,
											"将归属明确的客户分配到公海组，保留现有一致归属，将异常记录为待审核。实际判重继续使用全公司范围。",
										)
									: "Assign customers with unambiguous ownership to pool groups, keep consistent assignments, and record exceptions for review. Company-wide duplicate checking continues."}
						</DialogDescription>
					</DialogHeader>
					{error ? (
						<Alert>
							<AlertDescription>{error.message}</AlertDescription>
							<Button
								variant="outline"
								disabled={pending}
								onClick={async () => {
									setConfirmation(null);
									await onSaved();
								}}
							>
								{zh
									? localizeUiText(language, "放弃并重新加载")
									: "Discard and reload"}
							</Button>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={pending}
							onClick={() => setConfirmation(null)}
						>
							{zh ? localizeUiText(language, "返回") : "Back"}
						</Button>
						<Button disabled={!manage || pending} onClick={() => void submit()}>
							{pending
								? zh
									? localizeUiText(language, "正在处理…")
									: "Processing…"
								: zh
									? localizeUiText(language, "确认")
									: "Confirm"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}

function PoolOwnershipInspection({
	settingsVersion,
	enabled,
}: {
	settingsVersion: number;
	enabled: boolean;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const inspection = useQuery({
		...trpc.customerPoolOrganizations.ownershipCheck.queryOptions(),
		enabled: false,
	});
	const result =
		inspection.data?.settingsVersion === settingsVersion
			? inspection.data
			: null;
	const labels: Record<string, string> = zh
		? {
				NO_FOLLOWER: localizeUiText(language, "客户没有跟进人"),
				INACTIVE_FOLLOWER: localizeUiText(language, "跟进人已停用或不在工作区"),
				GROUP_MISMATCH: localizeUiText(language, "客户与跟进人所在组不一致"),
				GROUP_AMBIGUOUS: localizeUiText(language, "存在多个可选公海组"),
				NO_COMMON_GROUP: localizeUiText(language, "跟进人没有共同公海组"),
				DEFAULT_GROUP_MISSING: localizeUiText(language, "默认公海组未设置"),
			}
		: {
				NO_FOLLOWER: "No customer follower",
				INACTIVE_FOLLOWER: "Inactive or unavailable follower",
				GROUP_MISMATCH: "Customer and follower groups differ",
				GROUP_AMBIGUOUS: "Several possible pool groups",
				NO_COMMON_GROUP: "Followers have no common pool group",
				DEFAULT_GROUP_MISSING: "Default pool group is missing",
			};
	return (
		<>
			<Button
				variant="outline"
				disabled={!enabled || inspection.isFetching}
				onClick={() => void inspection.refetch()}
			>
				{inspection.isFetching
					? zh
						? localizeUiText(language, "正在检查…")
						: "Checking…"
					: zh
						? localizeUiText(language, "检查客户归属")
						: "Check customer ownership"}
			</Button>
			{inspection.isError ? (
				<Alert>
					<AlertDescription>{inspection.error.message}</AlertDescription>
				</Alert>
			) : null}
			{result ? (
				<>
					<p>
						{zh
							? localizeUiText(language, {
									parts: [
										"已检查 ",
										" 个客户；归属一致 ",
										" 个，需要归组 ",
										" 个，需要处理 ",
										" 个。",
									],
									values: [
										result.checked,
										result.ready,
										result.assignable,
										result.review,
									],
								})
							: `Checked ${result.checked} customers: ${result.ready} consistent, ${result.assignable} need assignment, ${result.review} need review.`}
					</p>
					<p>
						{zh
							? localizeUiText(language, "此检查不会更改客户归属或判重范围。")
							: "This check keeps customer assignments and duplicate scope unchanged."}
					</p>
					{result.reasons.length ? (
						<SimpleTable
							density="settings"
							columns={[
								{
									header: zh
										? localizeUiText(language, "需处理原因")
										: "Review reason",
								},
								{
									header: zh ? localizeUiText(language, "客户数") : "Customers",
								},
							]}
						>
							{result.reasons.map((row) => (
								<SimpleTableRow key={row.reason}>
									<TableCell>{labels[row.reason]}</TableCell>
									<TableCell>{row.count}</TableCell>
								</SimpleTableRow>
							))}
						</SimpleTable>
					) : null}
				</>
			) : null}
		</>
	);
}

function PoolConfiguration({
	data,
	manage,
	onSaved,
}: {
	data: PoolData;
	manage: boolean;
	onSaved: () => Promise<void>;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [enabled, setEnabled] = useState(data.settings.enabled);
	const [defaultGroupId, setDefaultGroupId] = useState(
		data.settings.defaultGroupId ?? "none",
	);
	const lock = useRef(false);
	const configure = useMutation(
		trpc.customerPoolOrganizations.configure.mutationOptions(),
	);
	async function submit() {
		if (!manage || lock.current) return;
		lock.current = true;
		try {
			await configure.mutateAsync({
				enabled,
				defaultGroupId: defaultGroupId === "none" ? null : defaultGroupId,
				version: data.settings.version,
			});
			await onSaved();
		} catch {
		} finally {
			lock.current = false;
		}
	}
	return (
		<FieldGroup>
			<Field>
				<FieldLabel htmlFor={id}>
					{zh ? localizeUiText(language, "启用公海分组") : "Enable pool groups"}
				</FieldLabel>
				<Switch
					id={id}
					checked={enabled}
					onCheckedChange={setEnabled}
					disabled={!manage || configure.isPending}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-default`}>
					{zh ? localizeUiText(language, "默认公海分组") : "Default pool group"}
				</FieldLabel>
				<Select
					value={defaultGroupId}
					onValueChange={setDefaultGroupId}
					disabled={!manage || configure.isPending}
				>
					<SelectTrigger id={`${id}-default`}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="none">
							{zh ? localizeUiText(language, "未设置") : "Not set"}
						</SelectItem>
						{data.groups.map((group) => (
							<SelectItem key={group.id} value={group.id}>
								{group.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</Field>
			<p>
				{zh
					? localizeUiText(language, "当前判重范围：")
					: "Current duplicate scope: "}
				{data.settings.activeDuplicateScope === "POOL_GROUP"
					? zh
						? localizeUiText(language, "相同公海分组")
						: "Same pool group"
					: zh
						? localizeUiText(language, "全公司")
						: "Entire company"}
			</p>
			{configure.isError ? (
				<Alert>
					<AlertDescription>{configure.error.message}</AlertDescription>
				</Alert>
			) : null}
			<Button
				disabled={
					!manage ||
					configure.isPending ||
					(enabled && defaultGroupId === "none")
				}
				onClick={() => void submit()}
			>
				{zh
					? localizeUiText(language, "保存公海配置")
					: "Save pool configuration"}
			</Button>
		</FieldGroup>
	);
}

function PoolGroupEditor({
	group,
	settingsVersion,
	members,
	onBusy,
	onCancel,
	onSaved,
}: {
	group: PoolGroup | null;
	settingsVersion: number;
	members: Members;
	onBusy: (busy: boolean) => void;
	onCancel: () => void;
	onSaved: () => Promise<void>;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [name, setName] = useState(group?.name ?? "");
	const [userIds, setUserIds] = useState(
		group?.members.map((member) => member.userId) ?? [],
	);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const create = useMutation(
		trpc.customerPoolOrganizations.create.mutationOptions(),
	);
	const save = useMutation(
		trpc.customerPoolOrganizations.save.mutationOptions(),
	);
	const missing = userIds.filter(
		(userId) => !members.some((member) => member.id === userId),
	);
	const unavailable = (group?.members ?? []).filter(
		(member) => !members.some((candidate) => candidate.id === member.userId),
	);
	async function submit() {
		if (lock.current || !name.trim()) return;
		lock.current = true;
		setBusy(true);
		onBusy(true);
		setError(null);
		try {
			if (group)
				await save.mutateAsync({
					id: group.id,
					version: group.version,
					name: name.trim(),
					userIds,
					settingsVersion,
				});
			else
				await create.mutateAsync({
					name: name.trim(),
					userIds,
					settingsVersion,
				});
			await onSaved();
		} catch (failure) {
			setError(
				failure instanceof Error
					? failure.message
					: zh
						? localizeUiText(language, "保存失败")
						: "Save failed.",
			);
		} finally {
			lock.current = false;
			setBusy(false);
			onBusy(false);
		}
	}
	return (
		<>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={id}>
						{zh ? localizeUiText(language, "公海分组名称") : "Pool group name"}
					</FieldLabel>
					<Input
						id={id}
						value={name}
						maxLength={50}
						onChange={(event) => setName(event.target.value)}
						disabled={busy}
					/>
				</Field>
				{members.map((member) => (
					<Field key={member.id}>
						<Checkbox
							id={`${id}-${member.id}`}
							checked={userIds.includes(member.id)}
							disabled={busy}
							onCheckedChange={(checked) =>
								setUserIds((current) =>
									checked === true
										? [...new Set([...current, member.id])]
										: current.filter((value) => value !== member.id),
								)
							}
						/>
						<FieldLabel htmlFor={`${id}-${member.id}`}>
							{member.name} ({member.email})
						</FieldLabel>
					</Field>
				))}
				{missing.length ? (
					<Alert>
						<AlertDescription>
							{zh
								? localizeUiText(
										language,
										"有原成员已停用或不在候选列表中，请先核对其客户归属。",
									)
								: "Some assigned members are inactive or unavailable. Review their customer ownership first."}
						</AlertDescription>
					</Alert>
				) : null}
				{unavailable.map((member, index) => (
					<Field key={member.userId}>
						<Checkbox
							id={`${id}-unavailable-${index}`}
							checked={userIds.includes(member.userId)}
							disabled={busy}
							onCheckedChange={(checked) =>
								setUserIds((current) =>
									checked === true
										? [...new Set([...current, member.userId])]
										: current.filter((value) => value !== member.userId),
								)
							}
						/>
						<FieldLabel htmlFor={`${id}-unavailable-${index}`}>
							{zh
								? localizeUiText(language, {
										parts: ["已停用或不可用的原成员 ", ""],
										values: [index + 1],
									})
								: `Inactive or unavailable assigned member ${index + 1}`}
						</FieldLabel>
					</Field>
				))}
			</FieldGroup>
			{error ? (
				<Alert>
					<AlertDescription>{error}</AlertDescription>
					<Button
						variant="outline"
						disabled={busy}
						onClick={() => {
							onCancel();
							void client.invalidateQueries({
								queryKey: trpc.customerPoolOrganizations.pathKey(),
							});
						}}
					>
						{zh
							? localizeUiText(language, "放弃草稿并重新读取")
							: "Discard draft and reload"}
					</Button>
				</Alert>
			) : null}
			<DialogFooter>
				<Button variant="outline" disabled={busy} onClick={onCancel}>
					{zh ? localizeUiText(language, "取消") : "Cancel"}
				</Button>
				<Button
					disabled={busy || !name.trim() || missing.length > 0}
					onClick={() => void submit()}
				>
					{zh ? localizeUiText(language, "保存公海分组") : "Save pool group"}
				</Button>
			</DialogFooter>
		</>
	);
}
