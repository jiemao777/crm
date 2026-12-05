"use client";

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
import { Input } from "@crm/ui/components/input";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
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
	sharing: { orders: boolean; mail: boolean; calendar: boolean };
};

export function useCustomerShareAllowed(companyId: string, isLead: boolean) {
	const access = useAccess();
	const record = useRecordAccess("company", companyId);
	return (
		!isLead &&
		(access.permission?.enabled === true ||
			access.permission?.systemRole === "owner" ||
			access.permission?.systemRole === "admin") &&
		access.can("company", "share") &&
		record.can("read") &&
		record.can("share")
	);
}

export function CustomerShareFollowing({
	companyId,
	isLead,
	open: controlledOpen,
	onOpenChange,
}: {
	companyId: string;
	isLead: boolean;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const sharingId = useId();
	const resourceLabels = {
		orders: zh ? localizeUiText(language, "客户订单") : "Customer orders",
		mail: zh ? localizeUiText(language, "客户邮件") : "Customer mail",
		calendar: zh ? localizeUiText(language, "客户日程") : "Customer calendar",
	};
	const [ownOpen, setOwnOpen] = useState(false);
	const controlled = controlledOpen !== undefined;
	const open = controlled ? controlledOpen : ownOpen;
	const setOpen = (next: boolean) => {
		if (!controlled) setOwnOpen(next);
		onOpenChange?.(next);
	};
	const [q, setQ] = useState("");
	const [sharing, setSharing] = useState({
		orders: false,
		mail: false,
		calendar: false,
	});
	const [selection, setSelection] = useState<Selection | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const allowed = useCustomerShareAllowed(companyId, isLead);
	const members = useQuery({
		...trpc.companies.followingMembersList.queryOptions({ id: companyId }),
		enabled: open && allowed,
		staleTime: 0,
		refetchInterval: 15000,
	});
	const targets = useQuery({
		...trpc.companies.followingShareTargets.queryOptions({ companyId, q }),
		enabled: open && allowed && !selection,
		staleTime: 0,
	});
	const share = useMutation(
		trpc.companies.shareFollowingMember.mutationOptions(),
	);
	async function submit() {
		if (!selection || !allowed || lock.current) return;
		lock.current = true;
		setBusy(true);
		setError(null);
		try {
			const { name, ...input } = selection;
			await share.mutateAsync(input);
			setSelection(null);
			setOpen(false);
			await Promise.all([
				client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
				client.invalidateQueries({ queryKey: trpc.access.pathKey() }),
			]);
		} catch {
			setError(
				zh
					? localizeUiText(
							language,
							"共享结果尚未确认，请重试原操作；若成员或权限已变化，请取消并重新选择。",
						)
					: "Sharing is not confirmed. Retry the original operation, or cancel and select again if members or permissions changed.",
			);
			await client.invalidateQueries({ queryKey: trpc.access.pathKey() });
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	return (
		<>
			{controlled ? null : (
				<Button
					variant="outline"
					disabled={!allowed}
					onClick={() => {
						setQ("");
						setSharing({ orders: false, mail: false, calendar: false });
						setError(null);
						setSelection(null);
						setOpen(true);
					}}
				>
					{zh ? localizeUiText(language, "共享客户") : "Share customer"}
				</Button>
			)}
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
							{zh ? localizeUiText(language, "共享客户") : "Share customer"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(
										language,
										"添加跟进人，保留当前负责人和其他跟进人。",
									)
								: "Add a following member while retaining the current owner and other members."}
						</DialogDescription>
					</DialogHeader>
					{!allowed ? (
						<Alert>
							<AlertDescription>
								{zh
									? localizeUiText(language, "没有此客户的共享权限。")
									: "You cannot share this customer."}
							</AlertDescription>
						</Alert>
					) : selection ? (
						<Alert>
							<AlertDescription>
								{zh
									? localizeUiText(language, {
											parts: ["确认将客户共享给 ", "？"],
											values: [selection.name],
										})
									: `Share this customer with ${selection.name}?`}
								<p>
									{zh ? localizeUiText(language, "同时共享：") : "Also share: "}
									{(["orders", "mail", "calendar"] as const)
										.filter((kind) => selection.sharing[kind])
										.map((kind) => resourceLabels[kind])
										.join(zh ? "、" : ", ") ||
										(zh ? localizeUiText(language, "无") : "None")}
								</p>
							</AlertDescription>
						</Alert>
					) : (
						<>
							{(["orders", "mail", "calendar"] as const).map((kind) => (
								<label key={kind} htmlFor={`${sharingId}-${kind}`}>
									<Checkbox
										id={`${sharingId}-${kind}`}
										checked={sharing[kind]}
										onCheckedChange={(checked) =>
											setSharing((current) => ({
												...current,
												[kind]: checked === true,
											}))
										}
									/>
									{zh
										? kind === "orders"
											? localizeUiText(language, "共享客户订单")
											: kind === "mail"
												? localizeUiText(language, "共享客户邮件")
												: localizeUiText(language, "共享客户日程")
										: kind === "orders"
											? "Share customer orders"
											: kind === "mail"
												? "Share customer mail"
												: "Share customer calendar"}
								</label>
							))}
							<Input
								aria-label={
									zh
										? localizeUiText(language, "搜索成员姓名")
										: "Search member name"
								}
								value={q}
								maxLength={100}
								onChange={(event) => setQ(event.target.value)}
							/>
							{targets.isError || members.isError ? (
								<Alert>
									<AlertDescription>
										{zh
											? localizeUiText(language, "读取失败，请刷新重试。")
											: "Could not load members. Refresh to retry."}
									</AlertDescription>
								</Alert>
							) : targets.isPending || members.isPending ? (
								<p>
									{zh
										? localizeUiText(language, "正在读取成员…")
										: "Loading members…"}
								</p>
							) : targets.data.length === 0 ? (
								<p>
									{zh
										? localizeUiText(
												language,
												"没有可选择的成员，请尝试其他姓名。",
											)
										: "No available members. Try another name."}
								</p>
							) : (
								<SimpleTable
									columns={[
										{
											header: zh ? localizeUiText(language, "成员") : "Member",
										},
										{
											header: zh ? localizeUiText(language, "操作") : "Action",
										},
									]}
								>
									{targets.data.map((member) => (
										<SimpleTableRow key={member.id}>
											<TableCell>{member.name}</TableCell>
											<TableCell>
												<Button
													variant="outline"
													disabled={
														busy || members.isError || members.isPending
													}
													onClick={() => {
														if (!members.data) return;
														setSelection({
															companyId,
															version: members.data.version,
															requestId: crypto.randomUUID(),
															targetUserId: member.id,
															name: member.name,
															sharing: { ...sharing },
														});
													}}
												>
													{zh ? localizeUiText(language, "选择") : "Select"}
												</Button>
											</TableCell>
										</SimpleTableRow>
									))}
								</SimpleTable>
							)}
						</>
					)}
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
								} else setOpen(false);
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
						{selection ? (
							<Button disabled={busy || !allowed} onClick={() => void submit()}>
								{busy
									? zh
										? localizeUiText(language, "处理中…")
										: "Working…"
									: error
										? zh
											? localizeUiText(language, "重试原操作")
											: "Retry original operation"
										: zh
											? localizeUiText(language, "确认共享")
											: "Confirm sharing"}
							</Button>
						) : (
							<Button
								variant="outline"
								disabled={busy || !allowed}
								onClick={() => {
									void targets.refetch();
									void members.refetch();
								}}
							>
								{zh ? localizeUiText(language, "刷新") : "Refresh"}
							</Button>
						)}
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
