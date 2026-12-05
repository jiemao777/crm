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
import { Field, FieldLabel } from "@crm/ui/components/field";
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
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";

type Settings = RouterOutputs["customerPoolOrganizations"]["settings"];
type Review =
	RouterOutputs["customerPoolOrganizations"]["ownershipReviews"]["items"][number];
type Action = "SET_GROUP" | "ADD_FOLLOWERS_TO_GROUP" | "RECHECK";

export function CustomerPoolOwnershipReviews({
	data,
	manage,
	onSaved,
}: {
	data: Settings;
	manage: boolean;
	onSaved: () => Promise<void>;
}) {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [page, setPage] = useState(0);
	const [draft, setDraft] = useState<{
		item: Review;
		settingsVersion: number;
		action: Action;
		groupId: string;
	} | null>(null);
	const lock = useRef(false);
	const active =
		data.settings.enabled &&
		(data.settings.requestedDuplicateScope === "POOL_GROUP" ||
			data.settings.activeDuplicateScope === "POOL_GROUP");
	const reviews = useQuery({
		...trpc.customerPoolOrganizations.ownershipReviews.queryOptions({ page }),
		enabled: active,
		refetchInterval: 15000,
	});
	const resolve = useMutation(
		trpc.customerPoolOrganizations.ownershipResolve.mutationOptions(),
	);
	const result =
		reviews.data?.settingsVersion === data.settings.version
			? reviews.data
			: null;
	const currentDraft = result?.items.find(
		(item) => item.companyId === draft?.item.companyId,
	);
	const draftAllowed =
		!!currentDraft &&
		!reviews.isError &&
		manage &&
		(draft?.action === "RECHECK"
			? currentDraft.status === "READY"
			: currentDraft.canChangeGroup);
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
	const title = (action: Action) =>
		action === "SET_GROUP"
			? zh
				? localizeUiText(language, "修改客户归属组")
				: "Change customer pool group"
			: action === "ADD_FOLLOWERS_TO_GROUP"
				? zh
					? localizeUiText(language, "将跟进人加入客户所在组")
					: "Add followers to customer pool group"
				: zh
					? localizeUiText(language, "重新检查并结束审核")
					: "Recheck and resolve review";
	function open(item: Review, action: Action) {
		if (!result || !manage) return;
		resolve.reset();
		setDraft({
			item,
			action,
			settingsVersion: result.settingsVersion,
			groupId: item.poolGroupId ?? "",
		});
	}
	async function submit() {
		if (!draft || !draftAllowed || lock.current) return;
		lock.current = true;
		try {
			const common = {
				companyId: draft.item.companyId,
				settingsVersion: draft.settingsVersion,
				reviewVersion: draft.item.reviewVersion,
				companyUpdatedAt: draft.item.companyUpdatedAt,
				poolVersion: draft.item.poolVersion,
				followingVersion: draft.item.followingVersion,
			};
			await resolve.mutateAsync(
				draft.action === "SET_GROUP"
					? { ...common, action: draft.action, groupId: draft.groupId }
					: { ...common, action: draft.action },
			);
			setDraft(null);
			await client.invalidateQueries({
				queryKey: trpc.customerPoolOrganizations.pathKey(),
			});
			await onSaved();
		} catch {
		} finally {
			lock.current = false;
		}
	}
	if (!active) return null;
	return (
		<>
			<h3>
				{zh
					? localizeUiText(language, "客户归属待审核")
					: "Customer ownership reviews"}
			</h3>
			<p>
				{zh
					? localizeUiText(
							language,
							"仅显示你有权读取的客户。修改归属或添加组成员还需要客户修改权限；停用跟进人请先通过客户跟进管理处理。",
						)
					: "Only customers you can read are listed. Changing groups or adding members also requires customer update permission. Handle inactive followers through customer following management first."}
			</p>
			{reviews.isError ? (
				<Alert>
					<AlertDescription>{reviews.error.message}</AlertDescription>
					<Button variant="outline" onClick={() => void reviews.refetch()}>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			) : !result ? (
				<p>
					{zh
						? localizeUiText(language, "正在读取审核记录…")
						: "Loading reviews…"}
				</p>
			) : (
				<>
					<p>
						{zh
							? localizeUiText(language, {
									parts: ["可见待审核客户：", ""],
									values: [result.total],
								})
							: `Visible customers awaiting review: ${result.total}`}
					</p>
					<SimpleTable
						density="settings"
						columns={[
							{
								header: zh
									? localizeUiText(language, "客户／编号")
									: "Customer / number",
							},
							{
								header: zh
									? localizeUiText(language, "客户公海组")
									: "Customer pool group",
							},
							{
								header: zh
									? localizeUiText(language, "跟进人／所属组")
									: "Followers / groups",
							},
							{
								header: zh
									? localizeUiText(language, "异常／当前检查")
									: "Issue / current check",
							},
							{
								header: zh
									? localizeUiText(language, "记录时间")
									: "Recorded at",
							},
							{
								align: "right",
								header: zh ? localizeUiText(language, "操作") : "Actions",
							},
						]}
					>
						{result.items.map((item) => (
							<SimpleTableRow key={item.companyId}>
								<TableCell>
									{item.name}
									<p>{item.customerNumber ?? "—"}</p>
								</TableCell>
								<TableCell>
									{item.poolGroupName ??
										(zh ? localizeUiText(language, "未归组") : "Unassigned")}
								</TableCell>
								<TableCell>
									{item.followers.map((follower) => (
										<p key={follower.id}>
											{follower.name ??
												(zh
													? localizeUiText(language, "不可用成员")
													: "Unavailable member")}
											{follower.disabled
												? zh
													? localizeUiText(language, "（已停用／不可用）")
													: " (inactive / unavailable)"
												: ""}{" "}
											·{" "}
											{follower.groups.map((group) => group.name).join(", ") ||
												(zh
													? localizeUiText(language, "未归组")
													: "Unassigned")}
										</p>
									))}
								</TableCell>
								<TableCell>
									{item.status === "READY"
										? zh
											? localizeUiText(language, "归属已一致，待确认")
											: "Ownership is consistent; confirm review"
										: item.reasons
												.map((reason) => labels[reason])
												.join(zh ? "、" : ", ")}
								</TableCell>
								<TableCell>
									{item.createdAt
										? new Date(item.createdAt).toLocaleString(
												localeFor(language),
											)
										: "—"}
								</TableCell>
								<TableCell className="text-right">
									<SettingsRowActions>
										<Button
											variant="link"
											size="sm"
											disabled={
												!manage || !item.canChangeGroup || resolve.isPending
											}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);
												open(item, "SET_GROUP");
											}}
										>
											{title("SET_GROUP")}
										</Button>
										<Button
											variant="link"
											size="sm"
											disabled={
												!manage ||
												!item.canChangeGroup ||
												!item.poolGroupId ||
												!item.followers.length ||
												item.followers.some((follower) => follower.disabled) ||
												resolve.isPending
											}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);
												open(item, "ADD_FOLLOWERS_TO_GROUP");
											}}
										>
											{title("ADD_FOLLOWERS_TO_GROUP")}
										</Button>
										<Button
											variant="link"
											size="sm"
											disabled={
												!manage || item.status !== "READY" || resolve.isPending
											}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);
												open(item, "RECHECK");
											}}
										>
											{title("RECHECK")}
										</Button>
									</SettingsRowActions>
								</TableCell>
							</SimpleTableRow>
						))}
						{!result.items.length ? (
							<SimpleTableRow>
								<TableCell colSpan={6}>
									<SettingsEmpty>
										{zh
											? localizeUiText(language, "当前页没有可见的待审核客户")
											: "No visible pending reviews on this page."}
									</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						) : null}
					</SimpleTable>
					<SettingsActionBar
						actions={
							<>
								<Button
									variant="outline"
									disabled={
										page === 0 || reviews.isFetching || resolve.isPending
									}
									onClick={() => setPage((value) => value - 1)}
								>
									{zh ? localizeUiText(language, "上一页") : "Previous"}
								</Button>
								<Button
									variant="outline"
									disabled={
										(page + 1) * 50 >= result.total ||
										page >= 1000 ||
										reviews.isFetching ||
										resolve.isPending
									}
									onClick={() => setPage((value) => value + 1)}
								>
									{zh ? localizeUiText(language, "下一页") : "Next"}
								</Button>
							</>
						}
					/>
				</>
			)}
			<Dialog
				open={!!draft && draftAllowed}
				onOpenChange={(open) => {
					if (!open && !resolve.isPending) setDraft(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>{draft ? title(draft.action) : ""}</DialogTitle>
						<DialogDescription>
							{draft?.action === "ADD_FOLLOWERS_TO_GROUP"
								? zh
									? localizeUiText(language, {
											parts: [
												"将“",
												"”当前所有有效跟进人加入“",
												"”。保留他们现有的组成员关系。",
											],
											values: [draft.item.name, draft.item.poolGroupName ?? ""],
										})
									: `Add all active followers of “${draft.item.name}” to “${draft.item.poolGroupName ?? ""}”, keeping their existing group memberships.`
								: draft?.action === "SET_GROUP"
									? zh
										? localizeUiText(language, {
												parts: ["为“", "”选择所有有效跟进人都属于的公海组。"],
												values: [draft.item.name],
											})
										: `Choose a pool group containing every active follower of “${draft.item.name}”.`
									: zh
										? localizeUiText(
												language,
												"重新核对客户和跟进人当前归属，只有一致时才结束审核。",
											)
										: "Check current customer and follower ownership again and resolve only when consistent."}
						</DialogDescription>
					</DialogHeader>
					{draft?.action === "SET_GROUP" ? (
						<Field>
							<FieldLabel htmlFor={id}>
								{zh
									? localizeUiText(language, "目标公海组")
									: "Target pool group"}
							</FieldLabel>
							<Select
								value={draft.groupId}
								onValueChange={(value) =>
									setDraft({ ...draft, groupId: value })
								}
								disabled={resolve.isPending}
							>
								<SelectTrigger id={id}>
									<SelectValue
										placeholder={
											zh
												? localizeUiText(language, "选择公海组")
												: "Select pool group"
										}
									/>
								</SelectTrigger>
								<SelectContent>
									{data.groups.map((group) => (
										<SelectItem key={group.id} value={group.id}>
											{group.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
					) : null}
					{resolve.isError ? (
						<Alert>
							<AlertDescription>{resolve.error.message}</AlertDescription>
							<Button
								variant="outline"
								disabled={resolve.isPending}
								onClick={async () => {
									setDraft(null);
									await reviews.refetch();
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
							disabled={resolve.isPending}
							onClick={() => setDraft(null)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={
								!manage ||
								resolve.isPending ||
								(draft?.action === "SET_GROUP" && !draft.groupId)
							}
							onClick={() => void submit()}
						>
							{resolve.isPending
								? zh
									? localizeUiText(language, "正在处理…")
									: "Processing…"
								: zh
									? localizeUiText(language, "确认处理")
									: "Confirm resolution"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
