"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	CustomerBatchDialogBody,
	CustomerBatchDialogContent,
} from "@crm/ui/components/customer-batch-dialog";
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { ChevronDown } from "lucide-react";
import { useId, useRef, useState } from "react";
import {
	clearCustomerOwnerPending,
	readCustomerOwnerPending,
	saveCustomerOwnerPending,
} from "@/lib/customer-owner-pending";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type Snapshot = { id: string; ownerId: string | null; updatedAt: string };
type Mode = "TRANSFER" | "REASSIGN";
type Request = {
	requestId: string;
	retainPreviousOwnerMail?: boolean;
	mode: Mode;
	targetUserId: string;
	companies: Snapshot[];
	sharing: { orders: boolean; mail: boolean; calendar: boolean };
};

export function CustomerOwnerTransfer({
	companyIds,
	disabled,
	onPendingChange,
	onComplete,
}: {
	companyIds: string[];
	disabled: boolean;
	onPendingChange: (value: boolean) => void;
	onComplete: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [open, setOpen] = useState(false);
	const [mode, setMode] = useState<Mode>("TRANSFER");
	const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
	const [reloadIds, setReloadIds] = useState<string[]>([]);
	const [target, setTarget] = useState<{ id: string; name: string } | null>(
		null,
	);
	const [picking, setPicking] = useState(false);
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const [sharing, setSharing] = useState({
		orders: false,
		mail: false,
		calendar: false,
	});
	const [retainMail, setRetainMail] = useState(false);
	const mailCapability = useQuery({
		...trpc.customerOwnership.mailCapabilities.queryOptions(),
		enabled: open,
	});
	const [busy, setBusy] = useState(false);
	const [attempted, setAttempted] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const request = useRef<Request | null>(null);
	const allowedFor = (value: Mode) =>
		access.can("company", "read") &&
		access.can("company", value === "REASSIGN" ? "reassign" : "assign") &&
		!!access.permission &&
		(access.permission.enabled ||
			["owner", "admin"].includes(access.permission.systemRole));
	const allowed = allowedFor(mode);
	const members = useQuery({
		...trpc.customerOwnership.targets.queryOptions({
			q,
			page,
			pageSize: 20,
			mode,
		}),
		enabled: open && allowed,
	});
	const mutation = useMutation(
		trpc.customerOwnership.transfer.mutationOptions(),
	);
	async function begin(value: Mode) {
		const userId = access.permission?.userId;
		if (
			lock.current ||
			disabled ||
			(!allowedFor("TRANSFER") && !allowedFor("REASSIGN")) ||
			!userId
		)
			return;
		try {
			const pending = readCustomerOwnerPending(window.localStorage, userId);
			if (pending) {
				request.current = pending.request;
				setMode(pending.request.mode);
				setSnapshots(pending.request.companies);
				setTarget({
					id: pending.request.targetUserId,
					name: pending.targetName,
				});
				setSharing(pending.request.sharing);
				setRetainMail(pending.request.retainPreviousOwnerMail ?? false);
				setAttempted(true);
				setOpen(true);
				setError(null);
				return;
			}
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : "无法读取未决请求");
			setOpen(true);
			return;
		}
		if (request.current) {
			setOpen(true);
			return;
		}
		if (!allowedFor(value)) return;
		const prepareIds = companyIds.length ? companyIds : reloadIds;
		if (!prepareIds.length) {
			setSnapshots([]);
			setTarget(null);
			setError(
				zh
					? localizeUiText(language, "当前账号没有未决归属请求")
					: "No pending ownership request for this account",
			);
			setOpen(true);
			return;
		}
		lock.current = true;
		setBusy(true);
		onPendingChange(true);
		setOpen(true);
		setMode(value);
		setError(null);
		setSnapshots([]);
		setTarget(null);
		setQ("");
		setPicking(false);
		setPage(1);
		setSharing({ orders: false, mail: false, calendar: false });
		setRetainMail(false);
		try {
			setSnapshots(
				await client.fetchQuery({
					...trpc.customerOwnership.prepare.queryOptions({
						companyIds: [...prepareIds],
						mode: value,
					}),
					staleTime: 0,
				}),
			);
		} catch (failure) {
			setError(
				failure instanceof Error
					? failure.message
					: zh
						? localizeUiText(language, "准备失败")
						: "Preparation failed",
			);
		} finally {
			lock.current = false;
			setBusy(false);
			onPendingChange(false);
		}
	}
	async function submit() {
		const userId = access.permission?.userId;
		if (
			lock.current ||
			!allowed ||
			!userId ||
			!target ||
			!snapshots.length ||
			members.isError
		)
			return;
		request.current ??= {
			requestId: crypto.randomUUID(),
			mode,
			targetUserId: target.id,
			companies: snapshots,
			sharing: {
				...sharing,
				mail: mailCapability.data?.enabled ? false : sharing.mail,
			},
			...(mailCapability.data?.enabled
				? { retainPreviousOwnerMail: retainMail }
				: {}),
		};
		setAttempted(true);
		lock.current = true;
		setBusy(true);
		onPendingChange(true);
		setError(null);
		try {
			saveCustomerOwnerPending(window.localStorage, {
				userId,
				targetName: target.name,
				request: request.current,
			});
			await mutation.mutateAsync(request.current);
			await Promise.all([
				client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
				client.invalidateQueries({ queryKey: trpc.customerSharing.pathKey() }),
				client.invalidateQueries({ queryKey: trpc.customerSettings.pathKey() }),
			]);
			clearCustomerOwnerPending(
				window.localStorage,
				userId,
				request.current.requestId,
			);
			request.current = null;
			setAttempted(false);
			setReloadIds([]);
			setSnapshots([]);
			setTarget(null);
			setSharing({ orders: false, mail: false, calendar: false });
			setRetainMail(false);
			setOpen(false);
			onComplete();
		} catch (failure) {
			setError(
				failure instanceof Error
					? failure.message
					: zh
						? localizeUiText(language, "提交失败")
						: "Submission failed",
			);
			if (
				failure instanceof TRPCClientError &&
				failure.data?.code === "CONFLICT" &&
				request.current
			) {
				try {
					clearCustomerOwnerPending(
						window.localStorage,
						userId,
						request.current.requestId,
					);
					setReloadIds(request.current.companies.map((company) => company.id));
					request.current = null;
					setAttempted(false);
					setSnapshots([]);
					setTarget(null);
				} catch (storageFailure) {
					setError(
						storageFailure instanceof Error
							? storageFailure.message
							: zh
								? localizeUiText(language, "无法清理未决请求")
								: "Unable to clear pending request",
					);
				}
			}
			await client.invalidateQueries({ queryKey: trpc.access.pathKey() });
		} finally {
			lock.current = false;
			setBusy(false);
			onPendingChange(false);
		}
	}
	const frozen = busy || attempted;
	return (
		<>
			<Button
				variant="outline"
				disabled={
					disabled ||
					(!companyIds.length
						? !allowedFor("TRANSFER") && !allowedFor("REASSIGN")
						: !allowedFor("TRANSFER")) ||
					busy
				}
				onClick={() => void begin("TRANSFER")}
			>
				{companyIds.length
					? zh
						? localizeUiText(language, "转移给")
						: "Transfer to"
					: zh
						? localizeUiText(language, "恢复未决归属")
						: "Recover pending ownership"}
			</Button>
			{companyIds.length > 0 && (
				<Button
					variant="outline"
					disabled={disabled || !allowedFor("REASSIGN") || busy || attempted}
					onClick={() => void begin("REASSIGN")}
				>
					{zh ? localizeUiText(language, "重新分配") : "Reassign"}
				</Button>
			)}
			<Dialog
				open={open && allowed}
				onOpenChange={(value) => {
					if (!lock.current) setOpen(value);
				}}
			>
				<CustomerBatchDialogContent kind="ownership">
					<DialogHeader>
						<DialogTitle>
							{mode === "TRANSFER"
								? zh
									? localizeUiText(language, "转移给")
									: "Transfer to"
								: zh
									? localizeUiText(language, "重新分配")
									: "Reassign"}
						</DialogTitle>
					</DialogHeader>
					<CustomerBatchDialogBody>
						<DialogDescription data-slot="customer-ownership-notice">
							{zh
								? localizeUiText(language, {
										parts: [
											"已选择 ",
											" 位客户。确定后更新跟进人，共享资源需另行勾选。",
										],
										values: [snapshots.length],
									})
								: `${snapshots.length} customers selected. Choose the owner and optional resource sharing.`}
						</DialogDescription>
						{error && (
							<Alert variant="destructive">
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						)}
						{!snapshots.length && !busy && (
							<Button onClick={() => void begin(mode)}>
								{zh
									? localizeUiText(language, "重新加载客户")
									: "Reload customers"}
							</Button>
						)}
						<Field>
							<FieldLabel htmlFor={`${id}-target`}>
								{mode === "TRANSFER"
									? zh
										? localizeUiText(language, "转移给")
										: "Transfer to"
									: zh
										? localizeUiText(language, "重新分配")
										: "Reassign"}
							</FieldLabel>
							<Popover open={picking} onOpenChange={setPicking}>
								<PopoverTrigger asChild>
									<Button
										id={`${id}-target`}
										variant="outline"
										data-slot="customer-owner-trigger"
										disabled={frozen}
										aria-label={
											zh
												? localizeUiText(language, "选择成员")
												: "Choose member"
										}
									>
										<span>
											{target?.name ??
												(zh
													? localizeUiText(language, "选择成员")
													: "Choose member")}
										</span>
										<ChevronDown />
									</Button>
								</PopoverTrigger>
								<PopoverContent
									align="start"
									data-slot="customer-owner-options"
								>
									<Input
										id={`${id}-search`}
										aria-label={
											zh
												? localizeUiText(language, "搜索成员")
												: "Find a member"
										}
										placeholder={
											zh
												? localizeUiText(language, "搜索成员")
												: "Find a member"
										}
										value={q}
										disabled={frozen}
										onChange={(event) => {
											setQ(event.target.value);
											setPage(1);
										}}
									/>
									{members.isError ? (
										<Alert variant="destructive">
											<AlertDescription>
												{members.error.message}
												<Button
													onClick={() => void members.refetch()}
													disabled={busy}
												>
													{zh ? localizeUiText(language, "重试") : "Retry"}
												</Button>
											</AlertDescription>
										</Alert>
									) : members.isPending ? (
										<p>
											{zh ? localizeUiText(language, "加载中…") : "Loading…"}
										</p>
									) : (
										<>
											<fieldset
												data-slot="customer-owner-results"
												className="min-w-0 border-0 p-0"
												aria-label={
													zh
														? localizeUiText(language, "选择成员")
														: "Choose member"
												}
											>
												{members.data.rows.map((member) => (
													<Button
														key={member.id}
														variant="ghost"
														aria-pressed={target?.id === member.id}
														disabled={frozen || members.isFetching}
														onClick={() => {
															setTarget(member);
															setPicking(false);
														}}
													>
														{member.name}
													</Button>
												))}
												{members.data.rows.length === 0 && (
													<p>
														{zh
															? localizeUiText(language, "没有可选成员")
															: "No matching members"}
													</p>
												)}
											</fieldset>
											{members.data.total > 20 && (
												<div data-slot="customer-owner-pagination">
													<Button
														variant="outline"
														disabled={
															frozen || page === 1 || members.isFetching
														}
														onClick={() => setPage(page - 1)}
													>
														{zh
															? localizeUiText(language, "上一页")
															: "Previous"}
													</Button>
													<span>
														{page} / {Math.ceil(members.data.total / 20)}
													</span>
													<Button
														variant="outline"
														disabled={
															frozen ||
															page * 20 >= members.data.total ||
															members.isFetching
														}
														onClick={() => setPage(page + 1)}
													>
														{zh ? localizeUiText(language, "下一页") : "Next"}
													</Button>
												</div>
											)}
										</>
									)}
								</PopoverContent>
							</Popover>
						</Field>
						<div data-slot="customer-ownership-sharing">
							{(["orders", "mail", "calendar"] as const).map((kind) => (
								<Field key={kind} orientation="horizontal">
									<Checkbox
										id={`${id}-${kind}`}
										checked={
											kind === "mail" && mailCapability.data?.enabled
												? false
												: sharing[kind]
										}
										disabled={
											frozen ||
											!access.can("company", "share") ||
											(kind === "mail" && mailCapability.data?.enabled === true)
										}
										onCheckedChange={(value) =>
											setSharing({ ...sharing, [kind]: value === true })
										}
									/>
									<FieldLabel htmlFor={`${id}-${kind}`}>
										{zh
											? {
													orders: localizeUiText(language, "共享客户订单"),
													mail: localizeUiText(language, "共享客户邮件"),
													calendar: localizeUiText(language, "共享客户日程"),
												}[kind]
											: `Share customer ${kind}`}
									</FieldLabel>
								</Field>
							))}
						</div>
						{mailCapability.data?.enabled && (
							<Alert>
								<AlertDescription>
									{zh
										? localizeUiText(
												language,
												"交接合格历史邮件，默认撤回原负责人的分发副本。遇到冲突时客户和邮件都不变更。个人邮箱原件与独立权限保留。",
											)
										: "Transfer eligible historical mail and revoke the previous owner’s distributed copies. Conflicts leave ownership and mail unchanged. Original mailbox copies and independent access are preserved."}
								</AlertDescription>
							</Alert>
						)}
						{mailCapability.data?.enabled && mailCapability.data.canRetain && (
							<Field orientation="horizontal">
								<Checkbox
									id={`${id}-retain-mail`}
									checked={retainMail}
									disabled={busy || attempted}
									onCheckedChange={(value) => setRetainMail(value === true)}
								/>
								<FieldLabel htmlFor={`${id}-retain-mail`}>
									{zh
										? localizeUiText(
												language,
												"保留原负责人已分发邮件（管理员）",
											)
										: "Keep previous owner’s distributed mail (administrator)"}
								</FieldLabel>
							</Field>
						)}
						{attempted && (
							<p>
								{zh
									? localizeUiText(language, "重试将使用原请求和客户快照。")
									: "Retry uses the original request and customer snapshot."}
							</p>
						)}
					</CustomerBatchDialogBody>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={busy}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "关闭") : "Close"}
						</Button>
						<Button
							disabled={
								busy ||
								!target ||
								!snapshots.length ||
								members.isError ||
								mailCapability.isPending ||
								mailCapability.isError
							}
							onClick={() => void submit()}
						>
							{busy
								? zh
									? localizeUiText(language, "处理中…")
									: "Working…"
								: attempted
									? zh
										? localizeUiText(language, "重试原请求")
										: "Retry original request"
									: zh
										? localizeUiText(language, "确定")
										: "Confirm"}
						</Button>
					</DialogFooter>
				</CustomerBatchDialogContent>
			</Dialog>
		</>
	);
}
