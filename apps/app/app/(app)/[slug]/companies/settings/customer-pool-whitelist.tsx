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
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import {
	CustomerPoolMemberPicker,
	type PoolMemberSelection,
} from "./customer-pool-member-picker";

type WhitelistMember =
	RouterOutputs["customerSettings"]["poolWhitelist"]["rows"][number];

export function CustomerPoolWhitelist({
	read,
	manage,
}: {
	read: boolean;
	manage: boolean;
}) {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [page, setPage] = useState(1);
	const [adding, setAdding] = useState(false);
	const [removing, setRemoving] = useState<WhitelistMember | null>(null);
	const [members, setMembers] = useState<PoolMemberSelection[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [working, setWorking] = useState(false);
	const lock = useRef(false);
	const query = useQuery({
		...trpc.customerSettings.poolWhitelist.queryOptions({
			page,
			pageSize: 20,
			q: "",
		}),
		enabled: read,
	});
	const change = useMutation(
		trpc.customerSettings.changePoolWhitelist.mutationOptions(),
	);
	const submit = async (deleting: boolean) => {
		if (
			lock.current ||
			!read ||
			!manage ||
			(deleting ? !removing : !adding || members.length === 0)
		)
			return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			await change.mutateAsync({
				mode: deleting ? "remove" : "add",
				userIds:
					deleting && removing
						? [removing.userId]
						: members.map((member) => member.id),
			});
			await client.invalidateQueries({
				queryKey: trpc.customerSettings.pathKey(),
			});
			if (deleting && query.data?.rows.length === 1 && page > 1)
				setPage(page - 1);
			setAdding(false);
			setRemoving(null);
			setMembers([]);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar
				actions={
					<Button
						type="button"
						disabled={
							!read || !manage || working || adding || removing !== null
						}
						onClick={(event) => {
							rememberTrigger(event.currentTarget);

							setError(null);
							setMembers([]);
							setAdding(true);
						}}
					>
						{zh ? localizeUiText(language, "添加成员") : "Add members"}
					</Button>
				}
			>
				<h2>
					{zh
						? localizeUiText(language, "自动移入公海白名单")
						: "Automatic release whitelist"}
				</h2>
			</SettingsActionBar>
			{query.isPending && (
				<p>
					{zh
						? localizeUiText(language, "正在加载白名单…")
						: "Loading whitelist…"}
				</p>
			)}
			{query.isError && (
				<Alert>
					<AlertDescription>{query.error.message}</AlertDescription>
					<Button
						type="button"
						variant="outline"
						disabled={working || query.isFetching}
						onClick={() => {
							void query.refetch();
						}}
					>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			)}
			{read && !query.isError && query.data && (
				<>
					<SimpleTable
						density="settings"
						columns={[
							{ header: zh ? localizeUiText(language, "成员") : "Member" },
							{
								align: "right",
								header: zh ? localizeUiText(language, "操作") : "Actions",
							},
						]}
					>
						{query.data.rows.map((row) => (
							<SimpleTableRow key={row.userId}>
								<TableCell>
									{row.user.name}
									{row.user.disabledAt
										? zh
											? localizeUiText(language, "（已停用）")
											: " (disabled)"
										: ""}
								</TableCell>
								<TableCell className="text-right">
									<SettingsRowActions>
										<Button
											type="button"
											variant="destructive-link"
											size="sm"
											disabled={
												!read ||
												!manage ||
												working ||
												adding ||
												removing !== null
											}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);

												setError(null);
												setRemoving(row);
											}}
										>
											{zh ? localizeUiText(language, "移除") : "Remove"}
										</Button>
									</SettingsRowActions>
								</TableCell>
							</SimpleTableRow>
						))}
						{query.data.rows.length === 0 && (
							<SimpleTableRow>
								<TableCell colSpan={2}>
									<SettingsEmpty>
										{zh ? localizeUiText(language, "暂无数据") : "No members"}
									</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						)}
					</SimpleTable>

					{query.data.total > 20 && (
						<SettingsActionBar
							actions={
								<>
									<Button
										type="button"
										variant="outline"
										disabled={
											working || adding || removing !== null || page <= 1
										}
										onClick={() => setPage(page - 1)}
									>
										{zh ? localizeUiText(language, "上一页") : "Previous"}
									</Button>
									<span>
										{page} / {Math.ceil(query.data.total / 20)}
									</span>
									<Button
										type="button"
										variant="outline"
										disabled={
											working ||
											adding ||
											removing !== null ||
											page * 20 >= query.data.total
										}
										onClick={() => setPage(page + 1)}
									>
										{zh ? localizeUiText(language, "下一页") : "Next"}
									</Button>
								</>
							}
						/>
					)}
				</>
			)}
			<Dialog
				open={adding}
				onOpenChange={(open) => {
					if (!open && !working) setAdding(false);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus} scrollable>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "添加白名单成员")
								: "Add whitelist members"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, "选择需要加入白名单的企业成员。")
								: "Select enterprise members to add to the whitelist."}
						</DialogDescription>
					</DialogHeader>
					<CustomerPoolMemberPicker
						value={members}
						onChange={setMembers}
						read={read}
						disabled={!manage || working}
					/>
					{error && (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={working}
							onClick={() => setAdding(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							type="button"
							disabled={!read || !manage || working || members.length === 0}
							onClick={() => {
								void submit(false);
							}}
						>
							{working
								? zh
									? localizeUiText(language, "正在保存…")
									: "Saving…"
								: zh
									? localizeUiText(language, "保存")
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
								? localizeUiText(language, "移除白名单成员")
								: "Remove whitelist member"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: ["确定移除 ", "？"],
										values: [removing?.user.name ?? ""],
									})
								: `Remove ${removing?.user.name ?? ""}?`}
						</DialogDescription>
					</DialogHeader>
					{error && (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={working}
							onClick={() => setRemoving(null)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							type="button"
							disabled={!read || !manage || working}
							onClick={() => {
								void submit(true);
							}}
						>
							{working
								? zh
									? localizeUiText(language, "正在移除…")
									: "Removing…"
								: zh
									? localizeUiText(language, "移除")
									: "Remove"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	);
}
