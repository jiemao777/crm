"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import {
	MailSettingsActions,
	MailSettingsEntry,
	MailSettingsList,
} from "@crm/ui/components/mail-settings-layout";
import { Spinner } from "@crm/ui/components/spinner";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import {
	currentMailImpact,
	currentMailPreview,
	nextMailImpactPage,
} from "./mail-impact-state";

type Preview = RouterOutputs["access"]["preview"];
type Impact = RouterOutputs["access"]["mailImpact"];
type Member = Preview["mailImpact"]["members"]["items"][number];
type SwitchInput = RouterInputs["access"]["setEnabled"];
type Props = {
	isOwner: boolean;
	policyPending: boolean;
	onSwitch: (input: SwitchInput) => void;
};

const actionLabels: Record<string, [string, string]> = {
	read: ["读取", "Read"],
	create: ["新建", "Create"],
	update: ["编辑", "Update"],
	delete: ["删除", "Delete"],
	send: ["发送／代发", "Send / send on behalf"],
	download: ["附件下载", "Download attachments"],
	intake: ["归档客户", "Customer intake"],
	share: ["共享", "Share"],
};
const sourceLabels: Record<string, [string, string]> = {
	INACTIVE: ["成员停用或未加入", "Inactive member"],
	COMPATIBILITY: ["兼容模式", "Compatibility mode"],
	SYSTEM_ROLE: ["系统角色（本人范围基线）", "System role (own scope baseline)"],
	BUSINESS_ROLE: ["业务角色", "Business role"],
	NONE: ["无授权", "No grant"],
	OWN: ["本人邮箱", "Own mailbox"],
	ACCOUNT_GRANT: ["账户授权", "Account grant"],
	LEGACY_SHARE: ["旧邮箱共享", "Legacy mailbox sharing"],
	LEGACY_GRANT: ["旧邮箱精细授权", "Legacy mailbox grant"],
};
const precedenceLabels: Record<string, [string, string]> = {
	OWNER: ["本人账户", "Own account"],
	ACCOUNT_OVERRIDES_LEGACY: [
		"账户授权覆盖旧授权",
		"Account grant overrides legacy grants",
	],
	LEGACY_DEFAULT_FALLBACK: [
		"默认账户沿用旧授权",
		"Legacy grants apply to the default account",
	],
	NONE: ["无账户授权来源", "No account grant source"],
};
const scopeLabels: Record<string, [string, string]> = {
	own: ["本人", "Own"],
	team: ["团队", "Team"],
	all: ["全部", "All"],
	shared: ["明确共享", "Explicit sharing"],
};

function PreviewBody({
	started,
	onRefresh,
	isOwner,
	policyPending,
	onSwitch,
}: Props & { started: boolean; onRefresh: () => void }) {
	const { language } = useLanguage();
	const txt = (zh: string, en: string) => (language === "zh" ? zh : en);
	const label = (labels: Record<string, [string, string]>, value: string) => {
		const names = labels[value];
		return names ? txt(...names) : value;
	};
	const trpc = useTRPC();
	const [memberCursors, setMemberCursors] = useState<string[]>([]);
	const [accountCursors, setAccountCursors] = useState<string[]>([]);
	const [expectedFingerprint, setExpectedFingerprint] = useState<string>();
	const [selected, setSelected] = useState<{
		userId: string;
		fingerprint: string;
	}>();
	const preview = useQuery({
		...trpc.access.preview.queryOptions({
			cursor: memberCursors.at(-1),
			limit: 25,
		}),
		enabled: started,
		staleTime: 0,
		refetchOnMount: "always",
		refetchInterval: 30_000,
		refetchIntervalInBackground: false,
		retry: false,
	});
	const previewState = {
		started,
		fetching: preview.isFetching,
		error: preview.isError,
		fetchedAfterMount: preview.isFetchedAfterMount,
		expectedFingerprint,
	};
	const previewData = currentMailPreview(previewState, preview.data);
	const expired =
		started &&
		!preview.isFetching &&
		!preview.isError &&
		!!expectedFingerprint &&
		preview.data?.fingerprint !== expectedFingerprint;
	const impact = useQuery({
		...trpc.access.mailImpact.queryOptions({
			fingerprint: selected?.fingerprint ?? "0".repeat(64),
			userId: selected?.userId ?? "",
			cursor: accountCursors.at(-1),
			limit: 25,
		}),
		enabled: !!previewData && selected?.fingerprint === previewData.fingerprint,
		staleTime: 0,
		refetchOnMount: "always",
		refetchInterval: 30_000,
		refetchIntervalInBackground: false,
		retry: false,
	});
	const data = currentMailPreview(
		{
			...previewState,
			detailError: !!selected && impact.isError,
			detailFingerprint: selected ? impact.data?.fingerprint : undefined,
		},
		preview.data,
	);
	const detail = currentMailImpact(
		data,
		selected?.userId,
		{
			fetching: impact.isFetching,
			error: impact.isError,
			fetchedAfterMount: impact.isFetchedAfterMount,
		},
		impact.data,
	);
	const canSwitch = !!data && !policyPending && (!selected || !!detail);
	function chooseMember(member: Member) {
		if (!data) return;
		setExpectedFingerprint(data.fingerprint);
		setSelected({ userId: member.userId, fingerprint: data.fingerprint });
		setAccountCursors([]);
	}
	function allowedActions(actions: Member["mailActions"]["compatibility"]) {
		return (
			actions
				.filter((action) => action.allowed)
				.map((action) => label(actionLabels, action.action))
				.join(txt("、", ", ")) || txt("无", "None")
		);
	}
	function flags(
		value: Impact["accounts"]["items"][number]["compatibilityCapabilities"],
	) {
		return [
			["read", value.canRead],
			["send", value.canSend],
			["download", value.canDownload],
		]
			.map(
				([action, allowed]) =>
					`${label(actionLabels, String(action))}：${allowed ? txt("允许", "Allowed") : txt("禁止", "Denied")}`,
			)
			.join(" · ");
	}
	function pager(kind: "members" | "accounts", nextCursor: string | null) {
		const history = kind === "members" ? memberCursors : accountCursors;
		const fetching =
			kind === "members" ? preview.isFetching : impact.isFetching;
		function changePage(next: boolean) {
			if (!data) return;
			if (kind === "members") {
				setExpectedFingerprint(data.fingerprint);
				setSelected(undefined);
				setAccountCursors([]);
				setMemberCursors((current) =>
					next ? nextMailImpactPage(current, nextCursor) : current.slice(0, -1),
				);
			} else {
				setAccountCursors((current) =>
					next ? nextMailImpactPage(current, nextCursor) : current.slice(0, -1),
				);
			}
		}
		return (
			<MailSettingsActions>
				<Button
					variant="outline"
					size="sm"
					disabled={!history.length || fetching}
					onClick={() => changePage(false)}
				>
					{txt("上一页", "Previous page")}
				</Button>
				<Badge variant="secondary">
					{txt(
						kind === "members" ? "成员第 " : "邮箱第 ",
						kind === "members" ? "Members page " : "Accounts page ",
					)}
					{history.length + 1}
					{txt(" 页", "")}
				</Badge>
				<Button
					variant="outline"
					size="sm"
					disabled={!nextCursor || fetching}
					onClick={() => changePage(true)}
				>
					{txt("下一页", "Next page")}
				</Button>
			</MailSettingsActions>
		);
	}
	return (
		<CardContent>
			<MailSettingsActions>
				<Button
					variant="outline"
					disabled={preview.isFetching || policyPending}
					onClick={onRefresh}
				>
					{started
						? txt("重新生成预览", "Refresh preview")
						: txt("生成预览", "Generate preview")}
				</Button>
			</MailSettingsActions>
			{started && preview.isFetching ? (
				<p role="status">
					<Spinner /> {txt("正在生成最新预览…", "Loading the current preview…")}
				</p>
			) : null}
			{started && preview.isError ? (
				<Alert variant="destructive">
					<AlertDescription>
						{preview.error.message} ·{" "}
						{txt(
							"请重新生成预览。旧结果已隐藏。",
							"Refresh the preview. Previous results are hidden.",
						)}
					</AlertDescription>
				</Alert>
			) : null}
			{expired ? (
				<Alert variant="destructive">
					<AlertDescription>
						{txt(
							"权限配置已变化，预览已失效。请重新生成后再查看或切换模式。",
							"Permission settings changed and this preview expired. Refresh before reviewing or switching modes.",
						)}
					</AlertDescription>
				</Alert>
			) : null}
			{selected && impact.isError ? (
				<Alert variant="destructive">
					<AlertDescription>
						{impact.error.message} ·{" "}
						{txt(
							"预览及邮箱详情已隐藏，请重新生成预览。",
							"The preview and mailbox details are hidden. Refresh the preview.",
						)}
					</AlertDescription>
				</Alert>
			) : null}
			{selected &&
			previewData &&
			impact.data &&
			impact.data.fingerprint !== previewData.fingerprint ? (
				<Alert variant="destructive">
					<AlertDescription>
						{txt(
							"邮箱详情与当前预览版本不一致。请重新生成预览。",
							"Mailbox details do not match the current preview. Refresh the preview.",
						)}
					</AlertDescription>
				</Alert>
			) : null}
			{data ? (
				<>
					<Alert>
						<AlertDescription>
							{txt(
								"本预览只读，不自动迁移人员、分配角色或授予邮箱。邮件操作资格不代表能访问其他人的邮箱；以下账户能力是权限判断结果，真实发送仍取决于运行配置及邮箱状态。",
								"This review does not migrate members, assign roles or grant mailboxes. Global mail action eligibility does not grant access to other mailboxes. Account capabilities describe permission checks; actual sending also depends on runtime settings and mailbox state.",
							)}
						</AlertDescription>
					</Alert>
					<p>
						{txt("当前模式：", "Current mode: ")}
						{data.enabled
							? txt("细化权限", "Granular permissions")
							: txt("兼容模式", "Compatibility mode")}{" "}
						· {txt("切换后：", "After switching: ")}
						{data.enabled
							? txt("兼容模式", "Compatibility mode")
							: txt("细化权限", "Granular permissions")}
					</p>
					<p>
						{txt(
							"邮件操作资格发生变化的成员：",
							"Members whose mail action eligibility changes: ",
						)}
						{data.mailImpact.changedActionMemberCount}/
						{data.mailImpact.totalMembers} ·{" "}
						{txt("有效成员：", "Active members: ")}
						{data.mailImpact.activeMembers} ·{" "}
						{txt("停用成员：", "Disabled members: ")}
						{data.mailImpact.disabledMembers}
					</p>
					<p>
						{txt("已映射的邮箱账户记录：", "Mapped mailbox account records: ")}
						{data.mailImpact.mailboxAccountRecordCount} ·{" "}
						{txt("旧邮箱授权记录：", "Legacy mailbox grant records: ")}
						{data.mailImpact.legacyGrantRecordCount} ·{" "}
						{txt("账户授权记录：", "Account grant records: ")}
						{data.mailImpact.accountGrantRecordCount} ·{" "}
						{txt("旧共享记录：", "Legacy sharing records: ")}
						{data.mailImpact.legacyShareRecordCount}
					</p>
					<p>
						{txt("未映射的旧 Zoho 邮箱：", "Unmapped legacy Zoho mailboxes: ")}
						{data.mailImpact.legacyZohoMailboxCount} ·{" "}
						{txt(
							"未映射的旧 Google 身份：",
							"Unmapped legacy Google identities: ",
						)}
						{data.mailImpact.legacyGoogleIdentityCount} ·{" "}
						{txt(
							"仅比较实际邮箱账户记录；这两类未关联身份只计数，不含其具体能力或历史邮件数量比较，也不会自动转为账户。",
							"Only actual mailbox account records are compared. These unlinked identities are counted separately; their capabilities and historical message counts are excluded. They are not converted to accounts automatically.",
						)}
					</p>
					{selected && impact.isFetching ? (
						<p role="status">
							<Spinner />{" "}
							{txt("正在读取成员邮箱影响…", "Loading member mailbox impact…")}
						</p>
					) : null}
					{detail ? (
						<Card>
							<CardHeader>
								<CardTitle>
									{detail.member.name} ·{" "}
									{txt("邮件权限变化", "Mail permission changes")}
								</CardTitle>
								<CardDescription>{detail.member.email}</CardDescription>
							</CardHeader>
							<CardContent>
								<p>
									{txt("全局邮件操作资格", "Global mail action eligibility")}
								</p>
								<MailSettingsList>
									{detail.member.mailActions.compatibility.map((before) => {
										const after = detail.member.mailActions.granular.find(
											(action) => action.action === before.action,
										);
										const describe = (action: typeof before | undefined) =>
											action
												? `${action.allowed ? txt("允许", "Allowed") : txt("禁止", "Denied")} · ${label(sourceLabels, action.source)}${action.scopes.length ? ` · ${action.scopes.map((scope) => label(scopeLabels, scope)).join(txt("、", ", "))}` : ""}`
												: txt("禁止", "Denied");
										return (
											<MailSettingsEntry
												key={before.action}
												title={label(actionLabels, before.action)}
												description={`${txt("兼容模式", "Compatibility")}: ${describe(before)}\n${txt("细化权限", "Granular")}: ${describe(after)}`}
												actions={
													detail.member.mailActions.changedActions.includes(
														before.action,
													) ? (
														<Badge variant="secondary">
															{txt("有变化", "Changed")}
														</Badge>
													) : null
												}
											/>
										);
									})}
								</MailSettingsList>
								<p>
									{txt(
										"已映射账户的具体权限",
										"Permissions for mapped mailbox accounts",
									)}
								</p>
								<MailSettingsList>
									{detail.accounts.items.map((account) => (
										<MailSettingsEntry
											key={account.id}
											title={`${account.email} · ${account.provider}`}
											description={`${txt("所有者", "Owner")}: ${account.ownerName ?? txt("未加入工作区", "Not a workspace member")} · ${account.enabled ? txt("已启用", "Enabled") : txt("已停用", "Disabled")}\n${txt("兼容模式", "Compatibility")}: ${flags(account.compatibilityCapabilities)} · ${label(sourceLabels, account.compatibilitySource)}\n${txt("细化权限", "Granular")}: ${flags(account.granularCapabilities)} · ${label(sourceLabels, account.granularSource)}\n${label(precedenceLabels, account.precedence)}\n${txt("变化动作", "Changed actions")}: ${account.changedActions.map((action) => label(actionLabels, action)).join(txt("、", ", ")) || txt("无", "None")}`}
											actions={
												<Badge variant="secondary">
													{account.changedActions.length
														? txt("有变化", "Changed")
														: txt("无变化", "Unchanged")}
												</Badge>
											}
										/>
									))}
								</MailSettingsList>
								{!detail.accounts.items.length ? (
									<p>
										{txt(
											"没有已映射的邮箱账户。",
											"No mapped mailbox accounts.",
										)}
									</p>
								) : null}
								{pager("accounts", detail.accounts.nextCursor)}
								<p>
									{txt(
										"该成员未映射的旧 Zoho 邮箱：",
										"This member's unmapped legacy Zoho mailboxes: ",
									)}
									{detail.legacyZohoMailboxCount} ·{" "}
									{txt("旧 Google 身份：", "Legacy Google identities: ")}
									{detail.legacyGoogleIdentityCount}
								</p>
							</CardContent>
						</Card>
					) : null}
					<MailSettingsList>
						{data.mailImpact.members.items.map((member) => (
							<MailSettingsEntry
								key={member.userId}
								title={`${member.name} · ${member.active ? txt("有效成员", "Active") : txt("停用或未加入", "Inactive")}`}
								description={`${member.email}\n${txt("兼容模式允许", "Allowed in compatibility")}: ${allowedActions(member.mailActions.compatibility)}\n${txt("细化权限允许", "Allowed in granular mode")}: ${allowedActions(member.mailActions.granular)}\n${txt("变化动作", "Changed actions")}: ${member.mailActions.changedActions.map((action) => label(actionLabels, action)).join(txt("、", ", ")) || txt("无", "None")}`}
								actions={
									<Button
										variant={
											selected?.userId === member.userId
												? "secondary"
												: "outline"
										}
										size="sm"
										onClick={() => chooseMember(member)}
									>
										{txt("查看邮箱影响", "View mailbox impact")}
									</Button>
								}
							/>
						))}
					</MailSettingsList>
					{pager("members", data.mailImpact.members.nextCursor)}
					<Card>
						<CardHeader>
							<CardTitle>
								{txt("客户与联系人访问范围", "Company and contact access")}
							</CardTitle>
						</CardHeader>
						<CardContent>
							<MailSettingsList>
								{data.rows.map((row) => (
									<MailSettingsEntry
										key={row.userId}
										title={row.name}
										description={`${txt("客户", "Companies")} ${row.companies}/${data.totalCompanies} · ${txt("联系人", "Contacts")} ${row.contacts}/${data.totalContacts} · ${row.roles.join(txt("、", ", ")) || txt("尚未分配角色", "No role assigned")}`}
										actions={
											row.missingRole ? (
												<Badge variant="secondary">
													{txt("缺少角色", "Missing role")}
												</Badge>
											) : null
										}
									/>
								))}
							</MailSettingsList>
						</CardContent>
					</Card>
				</>
			) : null}
			{isOwner && started ? (
				<MailSettingsActions>
					<Button
						disabled={!canSwitch}
						onClick={() => {
							if (canSwitch && data)
								onSwitch({
									enabled: !data.enabled,
									fingerprint: data.fingerprint,
									version: data.version,
								});
						}}
					>
						{data?.enabled
							? txt("恢复兼容模式", "Restore compatibility mode")
							: txt("启用细化权限", "Enable granular permissions")}
					</Button>
				</MailSettingsActions>
			) : null}
		</CardContent>
	);
}

export function MailImpactPreview(props: Props) {
	const { language } = useLanguage();
	const [generation, setGeneration] = useState(0);
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{language === "zh" ? "迁移预览" : "Migration preview"}
				</CardTitle>
				<CardDescription>
					{language === "zh"
						? "检查客户、联系人访问范围及当前配置的邮件操作与邮箱账户权限影响。"
						: "Review company and contact access, mail action eligibility and configured mailbox account permissions."}
				</CardDescription>
			</CardHeader>
			<PreviewBody
				key={generation}
				{...props}
				started={generation > 0}
				onRefresh={() => setGeneration((current) => current + 1)}
			/>
		</Card>
	);
}
