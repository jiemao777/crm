"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@crm/ui/components/alert-dialog";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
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
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@crm/ui/components/empty";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { MailSettingSelect } from "@crm/ui/components/mail-setting-select";
import {
	MailSettingsActions,
	MailSettingsEntry,
	MailSettingsGrid,
	MailSettingsList,
} from "@crm/ui/components/mail-settings-layout";
import { Separator } from "@crm/ui/components/separator";
import { Skeleton } from "@crm/ui/components/skeleton";
import { Spinner } from "@crm/ui/components/spinner";
import { Switch } from "@crm/ui/components/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "api/app-router";
import { useRouter } from "next/navigation";
import { parseAsString, useQueryState } from "nuqs";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useMailDateTime } from "@/lib/use-mail-date-time";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { GmailSentBackfill } from "./gmail-sent-backfill";
import { mailboxSyncFeedback } from "./mail-account-sync-feedback";

type Account =
	inferRouterOutputs<AppRouter>["mailAccounts"]["list"]["items"][number];
type Grant = inferRouterOutputs<AppRouter>["mailAccounts"]["grants"][number];
function useText() {
	const { language } = useLanguage();
	return (zh: UiText, en: string) => localizeUiText(language, zh, en);
}
function useRefreshAccounts() {
	const trpc = useTRPC();
	const queries = useQueryClient();
	const cache = useCrmCache();
	return async () => {
		await Promise.all([
			queries.invalidateQueries({ queryKey: trpc.mailAccounts.pathKey() }),
			queries.invalidateQueries({ queryKey: trpc.mailSettings.pathKey() }),
			queries.invalidateQueries({ queryKey: trpc.access.me.queryKey() }),
			queries.invalidateQueries({ queryKey: trpc.google.status.queryKey() }),
			queries.invalidateQueries({
				queryKey: trpc.google.zohoStatus.queryKey(),
			}),
			cache.mailSharing(),
		]);
	};
}
export function MailAccountSettingsTitle() {
	return useText()("邮箱账户", "Mailbox accounts");
}
export function MailAccountSettings({
	oauthResult,
}: {
	oauthResult?: string;
} = {}) {
	const txt = useText();
	const trpc = useTRPC();
	const access = useAccess();
	const refresh = useRefreshAccounts();
	const [connecting, setConnecting] = useState(false);
	const [manageId, setManageId] = useQueryState("manage", parseAsString);
	const workspaceUrl = useWorkspaceUrl();
	const accounts = useQuery({
		...trpc.mailAccounts.list.queryOptions(),
		enabled: access.can("mail", "read"),
	});
	const preferences = useQuery({
		...trpc.mailSettings.preferences.queryOptions({}),
		enabled: access.can("mail", "read"),
	});
	const google = useQuery(trpc.mailAccounts.googleStatus.queryOptions());
	const googleStart = useMutation(
		trpc.mailAccounts.startGoogle.mutationOptions({
			onError: (error) => toast.error(error.message),
		}),
	);
	const saveDefault = useMutation(
		trpc.mailSettings.savePreferences.mutationOptions({
			onSuccess: async () => {
				await refresh();
				toast.success(
					txt("默认发件邮箱已更新", "Default sending account updated"),
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const reconcile = useMutation(
		trpc.mailAccounts.reconcileGoogle.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	async function connectGoogle(accountId?: string) {
		try {
			const returnUrl = new URL(
				workspaceUrl("/settings/mail-accounts"),
				window.location.origin,
			).href;
			const result = await googleStart.mutateAsync({ returnUrl, accountId });
			window.location.assign(result.authorizationUrl);
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: txt("Google连接失败", "Google connection failed"),
			);
		}
	}
	if (access.pending) return <Skeleton />;
	if (!access.can("mail", "read"))
		return (
			<Alert>
				<AlertDescription>
					{txt("当前角色没有查看邮件的权限。", "Your role cannot read mail.")}
				</AlertDescription>
			</Alert>
		);
	const defaultId =
		preferences.data?.defaults.defaultSenderMailboxAccountId ?? null;
	return (
		<FieldGroup>
			<Card>
				<CardHeader>
					<CardTitle>
						{txt("我的邮箱与获授权邮箱", "My and delegated mailboxes")}
					</CardTitle>
					<CardDescription>
						{txt(
							"每个邮箱独立同步和授权。新增邮箱不会继承其他邮箱的共享或代发权限。",
							"Each mailbox syncs and grants access independently. New accounts do not inherit other mailbox permissions.",
						)}
					</CardDescription>
					<CardAction>
						<Button
							disabled={
								!access.can("mail", "update") || !accounts.data?.configured
							}
							onClick={() => setConnecting(true)}
						>
							{txt("添加邮箱", "Add mailbox")}
						</Button>
					</CardAction>
				</CardHeader>
				<CardContent>
					{oauthResult ? (
						<Alert
							variant={oauthResult === "failed" ? "destructive" : "default"}
						>
							<AlertDescription>
								{oauthResult === "connected"
									? txt(
											"Gmail邮箱已连接，只读授权已保存。",
											"Gmail is connected with read-only access.",
										)
									: oauthResult === "canceled"
										? txt(
												"Gmail授权已取消，邮箱未变更。",
												"Gmail authorization was canceled.",
											)
										: txt(
												"Gmail连接失败。请确认已允许回调地址，并重新授权读取邮件。",
												"Gmail could not connect. Check the allowed redirect URI and authorize mail read access again.",
											)}
							</AlertDescription>
						</Alert>
					) : null}
					{!accounts.data?.configured && accounts.data ? (
						<Alert>
							<AlertDescription>
								{txt(
									"邮箱凭据加密未配置，暂时不能连接 IMAP/Zoho 邮箱；已保存的邮件仍可查看。",
									"Mailbox credential encryption is unavailable. IMAP/Zoho connections are disabled; saved mail remains readable.",
								)}
							</AlertDescription>
						</Alert>
					) : null}
					<MailSettingsActions>
						<Button
							variant="outline"
							disabled={
								!access.can("mail", "update") ||
								!google.data?.configured ||
								googleStart.isPending
							}
							onClick={() => void connectGoogle()}
						>
							{googleStart.isPending ? (
								<Spinner data-icon="inline-start" />
							) : null}
							{txt("连接 Google（只读）", "Connect Google (read-only)")}
						</Button>
						<Button
							variant="outline"
							disabled={!access.can("mail", "update") || reconcile.isPending}
							onClick={() => reconcile.mutate()}
						>
							{txt(
								"更新已连接的 Google 邮箱",
								"Refresh linked Google accounts",
							)}
						</Button>
						<Button variant="ghost" onClick={() => void refresh()}>
							{txt("刷新列表", "Refresh list")}
						</Button>
					</MailSettingsActions>
					{!google.data?.configured && google.data ? (
						<p>
							{txt(
								"Google OAuth 或凭据加密尚未配置，连接入口暂不可用。",
								"Google OAuth or credential encryption is unavailable. Connecting Gmail is disabled.",
							)}
						</p>
					) : null}
					{google.data?.configured ? (
						<FieldDescription>
							{txt(
								"Google 控制台需要允许此回调地址：",
								"Allow this redirect URI in Google Cloud:",
							)}{" "}
							{google.data.callbackUrl}
						</FieldDescription>
					) : null}
					{accounts.isError ? (
						<Alert variant="destructive">
							<AlertDescription>{accounts.error.message}</AlertDescription>
						</Alert>
					) : !accounts.data ? (
						<Skeleton />
					) : accounts.data.items.length === 0 ? (
						<Empty>
							<EmptyHeader>
								<EmptyTitle>
									{txt("还没有邮箱账户", "No mailbox accounts")}
								</EmptyTitle>
								<EmptyDescription>
									{txt(
										"添加 IMAP 或 Zoho 邮箱，或连接 Google 读取新邮件。",
										"Add an IMAP or Zoho mailbox, or link Google to read new mail.",
									)}
								</EmptyDescription>
							</EmptyHeader>
						</Empty>
					) : (
						<MailSettingsList>
							{accounts.data.items.map((account) => (
								<AccountEntry
									key={account.id}
									account={account}
									managing={
										manageId === account.id &&
										account.owned &&
										access.can("mail", "update")
									}
									setManaging={(open) =>
										void setManageId(open ? account.id : null)
									}
									defaultId={defaultId}
									defaultVersion={preferences.data?.version}
									onConnectGoogle={() => void connectGoogle(account.id)}
									googleEnabled={
										!!google.data?.configured && !googleStart.isPending
									}
								/>
							))}
						</MailSettingsList>
					)}
				</CardContent>
			</Card>
			<Card>
				<CardHeader>
					<CardTitle>
						{txt("默认发件邮箱", "Default sending account")}
					</CardTitle>
					<CardDescription>
						{txt(
							"新邮件使用默认邮箱；回复与转发优先使用原邮件的邮箱。Gmail只读账户不能发件。",
							"New messages use your default account. Replies and forwards prefer the original mailbox. Read-only Gmail accounts cannot send.",
						)}
					</CardDescription>
				</CardHeader>
				<CardContent>
					{preferences.isError ? (
						<Alert variant="destructive">
							<AlertDescription>{preferences.error.message}</AlertDescription>
						</Alert>
					) : !preferences.data || !accounts.data ? (
						<Skeleton />
					) : (
						<MailSettingSelect
							label={txt("发件账户", "Sending account")}
							value={defaultId ?? "__auto__"}
							disabled={!access.can("mail", "update") || saveDefault.isPending}
							onChange={(value) => {
								if (!preferences.data) return;
								saveDefault.mutate({
									expectedVersion: preferences.data.version,
									settings: {
										defaultSenderMailboxAccountId:
											value === "__auto__" ? null : value,
									},
								});
							}}
							choices={[
								{
									value: "__auto__",
									label: txt(
										"自动选择可发送的本人邮箱",
										"Choose an available personal account",
									),
								},
								...accounts.data.items
									.filter(
										(account) =>
											account.owned && account.enabled && account.canSend,
									)
									.map((account) => ({
										value: account.id,
										label: account.label
											? `${account.label} · ${account.email}`
											: account.email,
									})),
								...(defaultId &&
								!accounts.data.items.some(
									(account) =>
										account.id === defaultId &&
										account.owned &&
										account.canSend &&
										account.enabled,
								)
									? [
											{
												value: defaultId,
												label: txt(
													"原默认账户已不可发送，请重新选择",
													"Previous default is unavailable; choose another",
												),
											},
										]
									: []),
							]}
						/>
					)}
				</CardContent>
			</Card>
			{connecting ? (
				<ConnectionDialog open onOpenChange={setConnecting} />
			) : null}
		</FieldGroup>
	);
}

function ConfirmAction({
	label,
	title,
	description,
	disabled,
	destructive,
	onConfirm,
}: {
	label: string;
	title: string;
	description: string;
	disabled?: boolean;
	destructive?: boolean;
	onConfirm: () => Promise<unknown>;
}) {
	const txt = useText();
	const [open, setOpen] = useState(false);
	const [pending, setPending] = useState(false);
	return (
		<AlertDialog
			open={open}
			onOpenChange={(value) => {
				if (!pending) setOpen(value);
			}}
		>
			<AlertDialogTrigger asChild>
				<Button
					variant={destructive ? "destructive" : "outline"}
					size="sm"
					disabled={disabled}
				>
					{label}
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{title}</AlertDialogTitle>
					<AlertDialogDescription>{description}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={pending}>
						{txt("取消", "Cancel")}
					</AlertDialogCancel>
					<AlertDialogAction
						variant={destructive ? "destructive" : "default"}
						disabled={pending}
						onClick={async (event) => {
							event.preventDefault();
							setPending(true);
							try {
								await onConfirm();
								setOpen(false);
							} catch {
							} finally {
								setPending(false);
							}
						}}
					>
						{pending ? <Spinner data-icon="inline-start" /> : null}
						{label}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
function AccountEntry({
	account,
	managing,
	setManaging,
	defaultId,
	defaultVersion,
	onConnectGoogle,
	googleEnabled,
}: {
	account: Account;
	managing: boolean;
	setManaging: (open: boolean) => void;
	defaultId: string | null;
	defaultVersion?: number | null;
	onConnectGoogle: () => void;
	googleEnabled: boolean;
}) {
	const formatDateTime = useMailDateTime();
	const txt = useText();
	const trpc = useTRPC();
	const access = useAccess();
	const refresh = useRefreshAccounts();
	const [sharing, setSharing] = useState(false);
	const update = useMutation(
		trpc.mailAccounts.update.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	const disconnect = useMutation(
		trpc.mailAccounts.disconnect.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	const deleteAccount = useMutation(
		trpc.mailAccounts.deleteAccount.mutationOptions({
			onSuccess: async () => {
				await refresh();
				toast.success(txt("邮箱绑定已删除", "Mailbox binding deleted"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const sync = useMutation(
		trpc.mailAccounts.syncNow.mutationOptions({
			onSuccess: async (result) => {
				await refresh();
				const feedback = mailboxSyncFeedback(result.sync, txt);
				toast[feedback.kind](feedback.message, {
					description: feedback.description,
				});
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const preference = useMutation(
		trpc.mailSettings.savePreferences.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	const pending =
		update.isPending ||
		disconnect.isPending ||
		preference.isPending ||
		deleteAccount.isPending;
	async function clearDefault() {
		if (defaultId === account.id && defaultVersion !== undefined)
			await preference.mutateAsync({
				expectedVersion: defaultVersion,
				settings: { defaultSenderMailboxAccountId: null },
			});
	}
	return (
		<>
			<MailSettingsEntry
				title={
					<>
						{account.label || account.email}{" "}
						{account.label ? account.email : null}{" "}
						<Badge variant="secondary">
							{account.provider === "GMAIL"
								? txt("Gmail只读", "Gmail read-only")
								: account.provider}
						</Badge>{" "}
						<Badge variant={account.enabled ? "outline" : "secondary"}>
							{account.enabled
								? txt("已启用", "Enabled")
								: txt("已停用", "Disabled")}
						</Badge>{" "}
						{defaultId === account.id ? (
							<Badge>{txt("默认发件", "Default sender")}</Badge>
						) : null}{" "}
						{!account.owned ? (
							<Badge variant="outline">{txt("获授权", "Delegated")}</Badge>
						) : null}
					</>
				}
				description={
					<>
						{txt("查看", "Read")}: {account.canRead ? "✓" : "—"} ·{" "}
						{txt("代发/发件", "Send")}: {account.canSend ? "✓" : "—"} ·{" "}
						{txt("下载附件", "Download")}: {account.canDownload ? "✓" : "—"}
						<br />
						{txt("同步状态", "Sync")}: {account.status} ·{" "}
						{account.lastSyncedAt
							? formatDateTime(account.lastSyncedAt)
							: txt("尚未同步", "Not synced yet")}
						{account.lastError ? (
							<>
								<br />
								{account.lastError}
							</>
						) : null}
						{account.owned ? (
							<>
								<br />
								{txt(
									"删除绑定前请先断开邮箱；有历史邮件或关联记录的邮箱仅支持断开。",
									"Disconnect before deleting. Mailboxes with history or linked records can only be disconnected.",
								)}
							</>
						) : null}
					</>
				}
				actions={
					account.owned ? (
						<>
							{account.provider === "GMAIL" ? (
								<GmailSentBackfill
									accountId={account.id}
									email={account.email}
									disabled={!account.enabled || !access.can("mail", "update")}
								/>
							) : null}
							{account.provider === "GMAIL" ? (
								<Button
									size="sm"
									variant="outline"
									disabled={!googleEnabled || !access.can("mail", "update")}
									onClick={onConnectGoogle}
								>
									{txt("重新授权 Gmail", "Reconnect Gmail")}
								</Button>
							) : null}
							<Button
								size="sm"
								variant="outline"
								disabled={!access.can("mail", "update")}
								onClick={() => setManaging(true)}
							>
								{txt("管理邮箱", "Manage")}
							</Button>
							<Button
								size="sm"
								variant="outline"
								disabled={!access.can("mail", "share")}
								onClick={() => setSharing(true)}
							>
								{txt("邮箱授权", "Permissions")}
							</Button>
							<Button
								size="sm"
								variant="outline"
								disabled={
									!account.enabled ||
									sync.isPending ||
									!access.can("mail", "update")
								}
								onClick={() =>
									sync.mutate({ accountId: account.id, backfill: false })
								}
							>
								{sync.isPending ? <Spinner data-icon="inline-start" /> : null}
								{txt("立即同步", "Sync now")}
							</Button>
							<ConfirmAction
								label={
									account.enabled
										? txt("停用", "Disable")
										: txt("启用", "Enable")
								}
								title={`${account.enabled ? txt("停用邮箱", "Disable mailbox") : txt("启用邮箱", "Enable mailbox")}: ${account.email}`}
								description={
									account.enabled
										? txt(
												"停止此邮箱的新邮件同步和发件，保留CRM历史邮件。若是默认邮箱，将改为自动选择。已排程的邮件发送前会重新检查权限与账户状态。",
												"Stop sync and sending for this mailbox; CRM history is retained. An existing default changes to automatic selection. Scheduled mail rechecks permissions and account status before sending.",
											)
										: txt(
												"恢复此邮箱的同步；SMTP凭据完整的账户可以发件，Gmail仍只读。",
												"Resume sync. Sending is available with complete SMTP credentials; Gmail remains read-only.",
											)
								}
								disabled={
									pending ||
									!access.can("mail", "update") ||
									(!account.enabled &&
										account.provider === "GMAIL" &&
										account.status === "NEEDS_RECONNECT")
								}
								onConfirm={async () => {
									if (account.enabled) await clearDefault();
									await update.mutateAsync({
										accountId: account.id,
										version: account.version,
										enabled: !account.enabled,
									});
								}}
							/>
							{account.enabled || account.status !== "NEEDS_RECONNECT" ? (
								<ConfirmAction
									label={txt("断开", "Disconnect")}
									title={`${txt("断开邮箱", "Disconnect mailbox")}: ${account.email}`}
									description={txt(
										"停用账户并移除保存的邮箱凭据，保留CRM历史邮件。恢复IMAP/Zoho需要重新填写密码，Gmail邮箱需要重新授权。",
										"Disable this account and remove saved mailbox credentials; retain CRM history. IMAP/Zoho requires new credentials. Authorize Gmail again to reconnect.",
									)}
									destructive
									disabled={pending || !access.can("mail", "update")}
									onConfirm={async () => {
										await clearDefault();
										await disconnect.mutateAsync({ accountId: account.id });
									}}
								/>
							) : null}
							<ConfirmAction
								label={txt("删除邮箱", "Delete mailbox")}
								title={`${txt("删除邮箱绑定", "Delete mailbox binding")}: ${account.email}`}
								description={txt(
									"仅删除本系统的邮箱绑定和空文件夹配置，不会删除邮箱服务商的账号或邮件。此操作不可撤销，之后可重新绑定。必须先断开邮箱；有邮件、草稿、授权或其他关联记录时将禁止删除。",
									"Remove this CRM binding and empty folder settings only, without deleting the provider account or messages. This cannot be undone; you can bind again later. Disconnect first. Mail, drafts, grants or other linked records prevent deletion.",
								)}
								destructive
								disabled={
									pending ||
									account.enabled ||
									account.status !== "NEEDS_RECONNECT" ||
									!access.can("mail", "delete")
								}
								onConfirm={async () => {
									await deleteAccount.mutateAsync({
										accountId: account.id,
										version: account.version,
									});
								}}
							/>
						</>
					) : null
				}
			/>
			{managing ? (
				<ManageAccountDialog
					key={`${account.id}:${account.version}`}
					account={account}
					onOpenChange={setManaging}
				/>
			) : null}
			{sharing ? (
				<GrantDialog account={account} onOpenChange={setSharing} />
			) : null}
		</>
	);
}

function TextField({
	label,
	value,
	onChange,
	type = "text",
	disabled,
	required,
	hint,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	type?: "text" | "email" | "password" | "number";
	disabled?: boolean;
	required?: boolean;
	hint?: string;
}) {
	const id = useId();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Input
				id={id}
				type={type}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				disabled={disabled}
				required={required}
				autoComplete={type === "password" ? "new-password" : "off"}
				min={type === "number" ? 1 : undefined}
				max={type === "number" ? 65535 : undefined}
			/>
			{hint ? <FieldDescription>{hint}</FieldDescription> : null}
		</Field>
	);
}
const regions = ["com", "eu", "in", "com.au", "jp", "com.cn", "sa"];
function ConnectionDialog({
	account,
	open,
	onOpenChange,
}: {
	account?: Account;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const txt = useText();
	const trpc = useTRPC();
	const refresh = useRefreshAccounts();
	const router = useRouter();
	const workspaceUrl = useWorkspaceUrl();
	const [mailboxType, setMailboxType] = useState<"ZOHO" | "MAIL_263" | "IMAP">(
		account?.provider === "IMAP"
			? account.imapHost === "imap.263.net" &&
				account.smtpHost === "smtp.263.net"
				? "MAIL_263"
				: "IMAP"
			: "ZOHO",
	);
	const provider: "ZOHO" | "IMAP" = mailboxType === "ZOHO" ? "ZOHO" : "IMAP";
	const [email, setEmail] = useState(account?.email ?? "");
	const [label, setLabel] = useState(account?.label ?? "");
	const [password, setPassword] = useState("");
	const [imapHost, setImapHost] = useState(
		account?.imapHost ?? "imap.zoho.com",
	);
	const [smtpHost, setSmtpHost] = useState(
		account?.smtpHost ?? "smtp.zoho.com",
	);
	const [imapPort, setImapPort] = useState(String(account?.imapPort ?? 993));
	const [smtpPort, setSmtpPort] = useState(String(account?.smtpPort ?? 465));
	const [imapSecure, setImapSecure] = useState(account?.imapSecure ?? true);
	const [smtpSecure, setSmtpSecure] = useState(account?.smtpSecure ?? true);
	const connect = useMutation(
		trpc.mailAccounts.connect.mutationOptions({
			onSuccess: async (result, input) => {
				setPassword("");
				await refresh();
				onOpenChange(false);
				const bound = result.items.find(
					(item) =>
						item.owned &&
						item.email === input.email.trim().toLowerCase() &&
						item.provider === input.provider,
				);
				if (!account && bound?.initialInboxSync) {
					toast.success(
						txt(
							"邮箱已连接，正在同步各文件夹的历史邮件",
							"Mailbox connected. Syncing mail folder history.",
						),
					);
					router.push(
						workspaceUrl(`/mail?account=${encodeURIComponent(bound.id)}`),
					);
					return;
				}
				toast.success(txt("邮箱已连接", "Mailbox connected"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	function chooseRegion(region: string) {
		setImapHost(`imap.zoho.${region}`);
		setSmtpHost(`smtp.zoho.${region}`);
		setImapPort("993");
		setSmtpPort("465");
		setImapSecure(true);
		setSmtpSecure(true);
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(value) => {
				if (!connect.isPending) onOpenChange(value);
			}}
		>
			<DialogContent
				size="wide"
				scrollable
				showCloseButton={!connect.isPending}
			>
				<DialogHeader>
					<DialogTitle>
						{account
							? txt("重新连接邮箱", "Reconnect mailbox")
							: txt("添加邮箱", "Add mailbox")}
					</DialogTitle>
					<DialogDescription>
						{txt(
							"填写服务商提供的邮箱设置。点击连接时将验证IMAP和SMTP；Zoho请使用应用专用密码。",
							"Use your provider’s mailbox settings. Connecting verifies IMAP and SMTP. Use an app password for Zoho.",
						)}
					</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						connect.mutate({
							accountId: account?.id,
							version: account?.version,
							provider,
							email: email.trim().toLowerCase(),
							label: label.trim(),
							password,
							imapHost: imapHost.trim().toLowerCase(),
							imapPort: Number(imapPort),
							imapSecure,
							smtpHost: smtpHost.trim().toLowerCase(),
							smtpPort: Number(smtpPort),
							smtpSecure,
						});
					}}
				>
					<FieldGroup>
						<MailSettingsGrid>
							<MailSettingSelect
								label={txt("邮箱类型", "Mailbox type")}
								value={mailboxType}
								disabled={connect.isPending || !!account}
								choices={[
									{ value: "ZOHO", label: "Zoho Mail" },
									{
										value: "MAIL_263",
										label: txt("263 企业邮箱", "263 Enterprise Mail"),
									},
									{
										value: "IMAP",
										label: txt(
											"其他 IMAP/SMTP 邮箱",
											"Other IMAP/SMTP mailbox",
										),
									},
								]}
								onChange={(value) => {
									if (value === "ZOHO") {
										setMailboxType("ZOHO");
										chooseRegion("com");
									} else if (value === "MAIL_263") {
										setMailboxType("MAIL_263");
										setImapHost("imap.263.net");
										setSmtpHost("smtp.263.net");
										setImapPort("993");
										setSmtpPort("465");
										setImapSecure(true);
										setSmtpSecure(true);
									} else {
										setMailboxType("IMAP");
										setImapHost("");
										setSmtpHost("");
										setImapPort("993");
										setSmtpPort("465");
										setImapSecure(true);
										setSmtpSecure(true);
									}
								}}
							/>
							<TextField
								label={txt("邮箱名称", "Mailbox label")}
								value={label}
								onChange={setLabel}
								disabled={connect.isPending}
							/>
							<TextField
								label={txt("邮箱地址", "Email address")}
								type="email"
								value={email}
								onChange={setEmail}
								disabled={connect.isPending || !!account}
								required
							/>
							<TextField
								label={txt(
									"邮箱密码 / 应用专用密码",
									"Password / app password",
								)}
								type="password"
								value={password}
								onChange={setPassword}
								disabled={connect.isPending}
								required
							/>
							{provider === "ZOHO" ? (
								<MailSettingSelect
									label={txt("Zoho数据中心", "Zoho data center")}
									value={imapHost.replace("imap.zoho.", "")}
									disabled={connect.isPending}
									choices={regions.map((region) => ({
										value: region,
										label: `zoho.${region}`,
									}))}
									onChange={chooseRegion}
								/>
							) : null}
							<TextField
								label={txt("IMAP服务器", "IMAP server")}
								value={imapHost}
								onChange={setImapHost}
								disabled={connect.isPending || provider === "ZOHO"}
								required
							/>
							<TextField
								label={txt("IMAP端口", "IMAP port")}
								type="number"
								value={imapPort}
								onChange={setImapPort}
								disabled={connect.isPending || provider === "ZOHO"}
								required
							/>
							<MailSettingSelect
								label={txt("IMAP加密", "IMAP encryption")}
								value={imapSecure ? "tls" : "starttls"}
								onChange={(value) => setImapSecure(value === "tls")}
								disabled={connect.isPending || provider === "ZOHO"}
								choices={[
									{ value: "tls", label: "TLS" },
									{ value: "starttls", label: "STARTTLS" },
								]}
							/>
							<TextField
								label={txt("SMTP服务器", "SMTP server")}
								value={smtpHost}
								onChange={setSmtpHost}
								disabled={connect.isPending || provider === "ZOHO"}
								required
							/>
							<TextField
								label={txt("SMTP端口", "SMTP port")}
								type="number"
								value={smtpPort}
								onChange={setSmtpPort}
								disabled={connect.isPending || provider === "ZOHO"}
								required
							/>
							<MailSettingSelect
								label={txt("SMTP加密", "SMTP encryption")}
								value={smtpSecure ? "tls" : "starttls"}
								onChange={(value) => setSmtpSecure(value === "tls")}
								disabled={connect.isPending || provider === "ZOHO"}
								choices={[
									{ value: "tls", label: "TLS" },
									{ value: "starttls", label: "STARTTLS" },
								]}
							/>
						</MailSettingsGrid>
						{connect.error ? (
							<Alert variant="destructive">
								<AlertDescription>{connect.error.message}</AlertDescription>
							</Alert>
						) : null}
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={connect.isPending}
								onClick={() => onOpenChange(false)}
							>
								{txt("取消", "Cancel")}
							</Button>
							<Button
								type="submit"
								disabled={
									connect.isPending ||
									!email.trim() ||
									!password ||
									!imapHost ||
									!smtpHost
								}
							>
								{connect.isPending ? (
									<Spinner data-icon="inline-start" />
								) : null}
								{txt("验证并连接", "Verify and connect")}
							</Button>
						</DialogFooter>
					</FieldGroup>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function ManageAccountDialog({
	account,
	onOpenChange,
}: {
	account: Account;
	onOpenChange: (open: boolean) => void;
}) {
	const txt = useText();
	const { t } = useLanguage();
	const trpc = useTRPC();
	const queries = useQueryClient();
	const refresh = useRefreshAccounts();
	const [label, setLabel] = useState(account.label);
	const [autoCreate, setAutoCreate] = useState(account.autoCreate);
	const autoCreateId = useId();
	const [reconnect, setReconnect] = useState(false);
	const update = useMutation(
		trpc.mailAccounts.update.mutationOptions({
			onSuccess: async (_result, input) => {
				await Promise.all([
					refresh(),
					input.autoCreate !== undefined
						? queries.invalidateQueries({
								queryKey: trpc.mailAdmin.customerCreation.pathKey(),
							})
						: undefined,
				]);
				toast.success(txt("邮箱设置已保存", "Mailbox settings saved"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<Dialog open onOpenChange={onOpenChange}>
			<DialogContent size="wide" scrollable>
				<DialogHeader>
					<DialogTitle>
						{txt("管理邮箱", "Manage mailbox")}: {account.email}
					</DialogTitle>
					<DialogDescription>
						{account.provider === "GMAIL"
							? txt(
									"Gmail仅支持读取新邮件；不提供SMTP、代发或发件别名。",
									"Gmail reads new mail only. SMTP, delegated sending and sending aliases are unavailable.",
								)
							: txt(
									"别名需收到验证码并验证后才能选作发件人。服务器也必须允许此别名发件。",
									"Verify an alias by email before choosing it as the sender. Your SMTP provider must also allow sending as this alias.",
								)}
					</DialogDescription>
				</DialogHeader>
				<FieldGroup>
					<form
						onSubmit={(event) => {
							event.preventDefault();
							update.mutate({
								accountId: account.id,
								version: account.version,
								label:
									label.trim() === account.label ? undefined : label.trim(),
								autoCreate:
									autoCreate === account.autoCreate ? undefined : autoCreate,
							});
						}}
					>
						<FieldGroup>
							<TextField
								label={txt("邮箱名称", "Mailbox label")}
								value={label}
								onChange={setLabel}
								disabled={update.isPending}
							/>
							<Field orientation="horizontal">
								<div className="grid gap-1">
									<FieldLabel htmlFor={autoCreateId}>
										{t("automation.mailAutoCreate")}
									</FieldLabel>
									<FieldDescription id={`${autoCreateId}-description`}>
										{t("zoho.autoCreateDescription")}
									</FieldDescription>
								</div>
								<Switch
									id={autoCreateId}
									aria-describedby={`${autoCreateId}-description`}
									checked={autoCreate}
									onCheckedChange={setAutoCreate}
									disabled={update.isPending}
								/>
							</Field>
							<MailSettingsActions>
								<Button
									type="submit"
									disabled={
										update.isPending ||
										(label.trim() === account.label &&
											autoCreate === account.autoCreate)
									}
								>
									{t("common.save")}
								</Button>
								{account.provider !== "GMAIL" ? (
									<Button
										type="button"
										variant="outline"
										onClick={() => setReconnect(true)}
									>
										{txt("重新连接", "Reconnect")}
									</Button>
								) : null}
							</MailSettingsActions>
						</FieldGroup>
					</form>
					{account.provider !== "GMAIL" ? (
						<>
							<Separator />
							<AliasManager account={account} />
						</>
					) : null}
				</FieldGroup>
				<DialogFooter>
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						{txt("关闭", "Close")}
					</Button>
				</DialogFooter>
				{reconnect ? (
					<ConnectionDialog
						account={account}
						open
						onOpenChange={setReconnect}
					/>
				) : null}
			</DialogContent>
		</Dialog>
	);
}
function AliasManager({ account }: { account: Account }) {
	const txt = useText();
	const trpc = useTRPC();
	const refresh = useRefreshAccounts();
	const [email, setEmail] = useState("");
	const [name, setName] = useState("");
	const [codes, setCodes] = useState<Record<string, string>>({});
	const added = useMutation(
		trpc.mailAccounts.addAlias.mutationOptions({
			onSuccess: async () => {
				setEmail("");
				setName("");
				await refresh();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const request = useMutation(
		trpc.mailAccounts.requestAliasVerification.mutationOptions({
			onSuccess: () =>
				toast.success(
					txt("验证码已发送到别名邮箱", "Verification code sent to the alias"),
				),
			onError: (error) => toast.error(error.message),
		}),
	);
	const verify = useMutation(
		trpc.mailAccounts.verifyAlias.mutationOptions({
			onSuccess: async () => {
				setCodes({});
				await refresh();
				toast.success(txt("别名已验证", "Alias verified"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const remove = useMutation(
		trpc.mailAccounts.removeAlias.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	const pending =
		added.isPending ||
		request.isPending ||
		verify.isPending ||
		remove.isPending;
	return (
		<FieldSet>
			<FieldLegend>{txt("发件别名", "Sending aliases")}</FieldLegend>
			<FieldDescription>
				{txt(
					"验证码会真实发送到该别名邮箱；密码和验证码不会显示在账户列表中。",
					"Requesting a code sends an actual verification email to that alias. Credentials and codes stay out of the account list.",
				)}
			</FieldDescription>
			<FieldGroup>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						added.mutate({
							accountId: account.id,
							email: email.trim().toLowerCase(),
							displayName: name.trim(),
						});
					}}
				>
					<FieldGroup>
						<MailSettingsGrid>
							<TextField
								label={txt("别名邮箱地址", "Alias email address")}
								type="email"
								value={email}
								onChange={setEmail}
								disabled={pending || !account.canSend}
								required
							/>
							<TextField
								label={txt("发件人显示名称", "Sender display name")}
								value={name}
								onChange={setName}
								disabled={pending || !account.canSend}
							/>
						</MailSettingsGrid>
						<MailSettingsActions>
							<Button
								type="submit"
								disabled={pending || !account.canSend || !email.trim()}
							>
								{txt("添加别名", "Add alias")}
							</Button>
						</MailSettingsActions>
					</FieldGroup>
				</form>
				<MailSettingsList>
					{account.aliases.map((alias) => (
						<MailSettingsEntry
							key={alias.id}
							title={
								<>
									{alias.displayName || alias.email}{" "}
									<Badge variant={alias.verified ? "outline" : "secondary"}>
										{alias.verified
											? txt("已验证", "Verified")
											: txt("未验证", "Unverified")}
									</Badge>
								</>
							}
							description={alias.email}
							actions={
								<>
									<Button
										size="sm"
										variant="outline"
										disabled={pending || !account.canSend}
										onClick={() =>
											request.mutate({
												accountId: account.id,
												aliasId: alias.id,
											})
										}
									>
										{txt("发送验证码", "Send code")}
									</Button>
									{!alias.verified ? (
										<>
											<TextField
												label={`${txt("验证码", "Verification code")} · ${alias.email}`}
												value={codes[alias.id] ?? ""}
												onChange={(value) =>
													setCodes((current) => ({
														...current,
														[alias.id]: value.replace(/\D/g, "").slice(0, 6),
													}))
												}
												disabled={pending}
											/>
											<Button
												size="sm"
												disabled={
													pending || (codes[alias.id] ?? "").length !== 6
												}
												onClick={() =>
													verify.mutate({
														accountId: account.id,
														aliasId: alias.id,
														code: codes[alias.id] ?? "",
													})
												}
											>
												{txt("验证别名", "Verify alias")}
											</Button>
										</>
									) : null}
									<ConfirmAction
										label={txt("移除别名", "Remove alias")}
										title={`${txt("移除发件别名", "Remove sending alias")}: ${alias.email}`}
										description={txt(
											"已有邮件保留原发件人；仍选择此别名的草稿必须重新选择发件人才能发送。",
											"Existing mail retains its sender. Drafts using this alias must choose a new sender before sending.",
										)}
										disabled={pending}
										destructive
										onConfirm={() =>
											remove.mutateAsync({
												accountId: account.id,
												aliasId: alias.id,
											})
										}
									/>
								</>
							}
						/>
					))}
				</MailSettingsList>
				{account.aliases.length === 0 ? (
					<p>{txt("尚未添加别名", "No aliases yet")}</p>
				) : null}
			</FieldGroup>
		</FieldSet>
	);
}

function GrantDialog({
	account,
	onOpenChange,
}: {
	account: Account;
	onOpenChange: (open: boolean) => void;
}) {
	const txt = useText();
	const trpc = useTRPC();
	const refresh = useRefreshAccounts();
	const [recipientId, setRecipientId] = useState("");
	const [flags, setFlags] = useState({
		canRead: true,
		canSend: false,
		canDownload: false,
	});
	const recipients = useQuery(
		trpc.mailAccounts.recipients.queryOptions({ accountId: account.id }),
	);
	const grants = useQuery(
		trpc.mailAccounts.grants.queryOptions({ accountId: account.id }),
	);
	const save = useMutation(
		trpc.mailAccounts.saveGrant.mutationOptions({
			onSuccess: async () => {
				setRecipientId("");
				await refresh();
				toast.success(txt("邮箱授权已更新", "Mailbox permissions updated"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const current = grants.data?.find(
		(grant) => grant.recipientId === recipientId,
	);
	const active =
		grants.data?.filter(
			(grant) => grant.canRead || grant.canSend || grant.canDownload,
		) ?? [];
	const names = new Map(
		recipients.data?.map((recipient) => [
			recipient.id,
			`${recipient.name} (${recipient.email})`,
		]),
	);
	const summary = (grant: Pick<Grant, "canRead" | "canSend" | "canDownload">) =>
		[
			grant.canRead ? txt("查看邮件", "Read messages") : null,
			grant.canSend ? txt("代发邮件", "Send on behalf") : null,
			grant.canDownload ? txt("下载附件", "Download attachments") : null,
		]
			.filter(Boolean)
			.join("、") || txt("无权限", "No permissions");
	return (
		<Dialog
			open
			onOpenChange={(value) => {
				if (!save.isPending) onOpenChange(value);
			}}
		>
			<DialogContent size="wide" scrollable>
				<DialogHeader>
					<DialogTitle>
						{txt("邮箱授权", "Mailbox permissions")}: {account.email}
					</DialogTitle>
					<DialogDescription>
						{txt(
							"授权仅适用于此邮箱。收件人还需具备角色对应的邮件权限；其他邮箱、个人草稿与设置不会共享。",
							"These permissions apply only to this mailbox and require matching role permissions. Other mailboxes, personal drafts and settings remain private.",
						)}
					</DialogDescription>
				</DialogHeader>
				{recipients.isError || grants.isError ? (
					<Alert variant="destructive">
						<AlertDescription>
							{recipients.error?.message ?? grants.error?.message}
						</AlertDescription>
					</Alert>
				) : !recipients.data || !grants.data ? (
					<Skeleton />
				) : (
					<FieldGroup>
						<MailSettingSelect
							label={txt("授权对象", "Recipient")}
							value={recipientId || "__choose__"}
							choices={[
								{
									value: "__choose__",
									label: txt("请选择成员", "Choose a member"),
								},
								...recipients.data.map((recipient) => ({
									value: recipient.id,
									label: `${recipient.name} (${recipient.email})`,
								})),
							]}
							disabled={save.isPending}
							onChange={(value) => {
								const id = value === "__choose__" ? "" : value;
								const existing = grants.data?.find(
									(grant) => grant.recipientId === id,
								);
								setRecipientId(id);
								setFlags({
									canRead: existing?.canRead ?? true,
									canSend: existing?.canSend ?? false,
									canDownload: existing?.canDownload ?? false,
								});
							}}
						/>
						<FieldSet>
							<FieldLegend>
								{txt("允许的操作", "Allowed operations")}
							</FieldLegend>
							<FieldGroup>
								{(["canRead", "canSend", "canDownload"] as const).map(
									(field) => (
										<PermissionCheckbox
											key={field}
											label={
												field === "canRead"
													? txt("查看邮件", "Read messages")
													: field === "canSend"
														? txt("代发邮件", "Send on behalf")
														: txt("下载附件", "Download attachments")
											}
											checked={flags[field]}
											disabled={
												save.isPending ||
												(field === "canSend" &&
													(account.provider === "GMAIL" || !account.canSend))
											}
											onChange={(value) =>
												setFlags((previous) => ({
													...previous,
													[field]: value,
													...(field === "canRead" && !value
														? { canDownload: false }
														: field === "canDownload" && value
															? { canRead: true }
															: {}),
												}))
											}
										/>
									),
								)}
							</FieldGroup>
						</FieldSet>
						{account.provider === "GMAIL" ? (
							<Alert>
								<AlertDescription>
									{txt(
										"Gmail只读账户不能授权代发。",
										"Read-only Gmail accounts cannot grant sending access.",
									)}
								</AlertDescription>
							</Alert>
						) : null}
						<MailSettingsActions>
							<ConfirmAction
								label={txt("保存授权", "Save permissions")}
								title={txt("确认邮箱授权", "Confirm mailbox permissions")}
								description={`${account.email} → ${names.get(recipientId) ?? recipientId}: ${summary(flags)}. ${txt("修改授权会取消该成员待执行的邮件Agent任务。", "Changing permissions cancels this member’s pending mail Agent tasks.")}`}
								disabled={!recipientId || save.isPending}
								onConfirm={() =>
									save.mutateAsync({
										accountId: account.id,
										recipientId,
										version: current?.version ?? 0,
										...flags,
									})
								}
							/>
						</MailSettingsActions>
						<Separator />
						<MailSettingsList>
							{active.map((grant) => (
								<MailSettingsEntry
									key={grant.recipientId}
									title={names.get(grant.recipientId) ?? grant.recipientId}
									description={summary(grant)}
									actions={
										<ConfirmAction
											label={txt("撤销授权", "Revoke permissions")}
											title={txt(
												"撤销此邮箱的全部授权",
												"Revoke all permissions for this mailbox",
											)}
											description={`${account.email} → ${names.get(grant.recipientId) ?? grant.recipientId}. ${txt("该成员将无法查看、下载或代发此邮箱邮件；已有代发草稿和排程发送会再次校验并阻止发送。本人邮箱及其他授权不变。", "This member will lose read, download and delegated send access. Existing delegated drafts and scheduled sends recheck and block sending. Their own mailboxes and other grants are unchanged.")}`}
											destructive
											disabled={save.isPending}
											onConfirm={() =>
												save.mutateAsync({
													accountId: account.id,
													recipientId: grant.recipientId,
													version: grant.version,
													canRead: false,
													canSend: false,
													canDownload: false,
												})
											}
										/>
									}
								/>
							))}
						</MailSettingsList>
						{!active.length ? (
							<p>
								{txt(
									"此邮箱暂无授权成员",
									"No delegated members for this mailbox",
								)}
							</p>
						) : null}
					</FieldGroup>
				)}
				<DialogFooter>
					<Button
						variant="outline"
						disabled={save.isPending}
						onClick={() => onOpenChange(false)}
					>
						{txt("关闭", "Close")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
function PermissionCheckbox({
	label,
	checked,
	disabled,
	onChange,
}: {
	label: string;
	checked: boolean;
	disabled: boolean;
	onChange: (value: boolean) => void;
}) {
	const id = useId();
	return (
		<Field orientation="horizontal">
			<Checkbox
				id={id}
				checked={checked}
				disabled={disabled}
				onCheckedChange={(value) => onChange(value === true)}
			/>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
		</Field>
	);
}
