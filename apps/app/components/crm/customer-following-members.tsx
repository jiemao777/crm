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
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useRecordStack } from "@/components/crm/record-sheet/record-stack";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";

type Selection = {
	companyId: string;
	version: number;
	requestId: string;
	targetUserId: string;
	name: string;
	self: boolean;
};

export function CustomerFollowingMembers({
	companyId,
	onExited,
}: {
	companyId: string;
	onExited?: () => void;
}) {
	const trpc = useTRPC();
	const { close } = useRecordStack();
	const client = useQueryClient();
	const access = useAccess();
	const record = useRecordAccess("company", companyId);
	const { language } = useLanguage();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const [selection, setSelection] = useState<Selection | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const readable = record.can("read");
	const query = useQuery({
		...trpc.companies.followingMembersList.queryOptions({ id: companyId }),
		enabled: open && readable,
		staleTime: 0,
		refetchInterval: 15000,
	});
	const cancel = useMutation(trpc.companies.cancelFollowing.mutationOptions());
	const remove = useMutation(
		trpc.companies.removeFollowingMember.mutationOptions(),
	);
	const allowed = (self: boolean) =>
		readable &&
		access.can("company", self ? "cancel_following" : "remove_follower") &&
		record.can(self ? "cancel_following" : "remove_follower");
	async function submit() {
		if (!selection || !allowed(selection.self) || lock.current) return;
		lock.current = true;
		setBusy(true);
		setError(null);
		try {
			const { name, self, ...input } = selection;
			const result = self
				? await cancel.mutateAsync(input)
				: await remove.mutateAsync(input);
			setSelection(null);
			await Promise.all([
				client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
				client.invalidateQueries({ queryKey: trpc.access.pathKey() }),
			]);
			if (self || result.poolState === "PUBLIC") {
				setOpen(false);
				if (onExited) onExited();
				else close();
			}
		} catch {
			setError(
				zh
					? localizeUiText(
							language,
							"操作结果尚未确认，请重试。若权限或成员已变化，请关闭确认并刷新列表。",
						)
					: "The result is not confirmed. Retry, or close confirmation and refresh if permissions or members changed.",
			);
			await client.invalidateQueries({ queryKey: trpc.access.pathKey() });
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	return (
		<>
			<Button
				variant="outline"
				disabled={!readable}
				onClick={() => {
					setError(null);
					setOpen(true);
				}}
			>
				{zh ? localizeUiText(language, "跟进人") : "Following members"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(next) => {
					if (!lock.current) {
						setOpen(next);
						if (!next) {
							setSelection(null);
							setError(null);
						}
					}
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "客户跟进人")
								: "Customer following members"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(
										language,
										"取消跟进只退出自己的关系。最后一位跟进人退出后，客户进入公海。",
									)
								: "Cancel following removes your relationship. The customer enters the public pool when the last member leaves."}
						</DialogDescription>
					</DialogHeader>
					{!readable ? (
						<Alert>
							<AlertDescription>
								{zh
									? localizeUiText(language, "没有该客户的读取权限。")
									: "You cannot read this customer."}
							</AlertDescription>
						</Alert>
					) : query.isError ? (
						<Alert>
							<AlertDescription>
								{zh
									? localizeUiText(language, "跟进人读取失败，请刷新重试。")
									: "Could not load following members. Refresh to retry."}
							</AlertDescription>
						</Alert>
					) : query.isPending ? (
						<p>
							{zh
								? localizeUiText(language, "正在读取跟进人…")
								: "Loading following members…"}
						</p>
					) : (
						<SimpleTable
							columns={[
								{ header: zh ? localizeUiText(language, "跟进人") : "Member" },
								{ header: zh ? localizeUiText(language, "操作") : "Action" },
							]}
						>
							{query.data.members.map((member) => {
								const self = member.id === access.permission?.userId;
								return (
									<SimpleTableRow key={member.id}>
										<TableCell>{member.name}</TableCell>
										<TableCell>
											<Button
												variant="outline"
												disabled={!allowed(self) || busy || !!selection}
												onClick={() => {
													setError(null);
													setSelection({
														companyId,
														version: query.data.version,
														requestId: crypto.randomUUID(),
														targetUserId: member.id,
														name: member.name,
														self,
													});
												}}
											>
												{self
													? zh
														? localizeUiText(language, "取消自身跟进")
														: "Cancel my following"
													: zh
														? localizeUiText(language, "移除跟进人")
														: "Remove member"}
											</Button>
										</TableCell>
									</SimpleTableRow>
								);
							})}
						</SimpleTable>
					)}
					{selection && readable ? (
						<Alert>
							<AlertDescription>
								{zh
									? localizeUiText(language, {
											parts: [
												"确认",
												"？此成员将不再通过跟进关系访问客户，相关待执行任务将停止。",
											],
											values: [
												selection.self
													? "取消自身跟进"
													: `移除 ${selection.name}`,
											],
										})
									: `Confirm ${selection.self ? "leaving this customer" : `removing ${selection.name}`}? Access through following and related pending tasks will stop.`}
							</AlertDescription>
						</Alert>
					) : null}
					{error ? (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={busy}
							onClick={() => {
								if (selection) {
									setSelection(null);
									setError(null);
								} else {
									setOpen(false);
								}
							}}
						>
							{selection
								? zh
									? localizeUiText(language, "取消")
									: "Cancel"
								: zh
									? localizeUiText(language, "关闭")
									: "Close"}
						</Button>
						<Button
							variant="outline"
							disabled={busy || !!selection || !readable}
							onClick={() => void query.refetch()}
						>
							{zh ? localizeUiText(language, "刷新") : "Refresh"}
						</Button>
						{selection ? (
							<Button
								variant="destructive"
								disabled={busy || !allowed(selection.self)}
								onClick={() => void submit()}
							>
								{busy
									? zh
										? localizeUiText(language, "处理中…")
										: "Working…"
									: error
										? zh
											? localizeUiText(language, "重试原操作")
											: "Retry original operation"
										: zh
											? localizeUiText(language, "确认")
											: "Confirm"}
							</Button>
						) : null}
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
