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
import { FieldGroup } from "@crm/ui/components/field";
import {
	MailSettingsActions,
	MailSettingsEntry,
	MailSettingsList,
} from "@crm/ui/components/mail-settings-layout";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import {
	type InventoryCursorHistories,
	type InventoryCursorKey,
	inventoryQueryCursors,
	nextInventoryPage,
	previousInventoryPage,
	resetInventoryMemberCursors,
} from "./mail-inventory-cursors";

type Inventory = RouterOutputs["accessHierarchy"]["mailInventory"];
type Capabilities = {
	canRead: boolean;
	canSend: boolean;
	canDownload: boolean;
};

const actionLabels: Record<string, [string, string]> = {
	read: ["读取", "Read"],
	create: ["新建", "Create"],
	update: ["编辑", "Edit"],
	delete: ["删除", "Delete"],
	send: ["发送", "Send"],
	download: ["附件下载", "Download attachments"],
	intake: ["归档客户", "Customer intake"],
	share: ["共享", "Share"],
};
const scopeLabels: Record<string, [string, string]> = {
	own: ["本人", "Own"],
	team: ["团队", "Team"],
	all: ["全员", "All"],
	shared: ["明示共享", "Explicit sharing"],
};

export function MailPermissionInventory() {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const actionName = (action: string) => {
		const label = actionLabels[action];
		return label ? txt(...label) : action;
	};
	const scopeName = (scope: string) => {
		const label = scopeLabels[scope];
		return label ? txt(...label) : scope;
	};
	const trpc = useTRPC();
	const [memberId, setMemberId] = useState<string>();
	const [histories, setHistories] = useState<InventoryCursorHistories>({});
	const cursors = inventoryQueryCursors(histories);
	const query = useQuery({
		...trpc.accessHierarchy.mailInventory.queryOptions({
			...cursors,
			memberId,
			limit: 25,
			detailLimit: 25,
		}),
		staleTime: 0,
		refetchInterval: 30_000,
		refetchIntervalInBackground: false,
		retry: false,
	});
	const data = query.isError ? undefined : query.data;
	function chooseMember(next: string) {
		setMemberId(next);
		setHistories(resetInventoryMemberCursors);
	}
	function pager(key: InventoryCursorKey, nextCursor: string | null) {
		const previous = histories[key] ?? [];
		return (
			<MailSettingsActions>
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={!previous.length || query.isFetching}
					onClick={() =>
						setHistories((current) => previousInventoryPage(current, key))
					}
				>
					{txt("上一页", "Previous page")}
				</Button>
				<Badge variant="secondary">
					{txt("第", "Page ")}
					{previous.length + 1}
					{txt("页", "")}
				</Badge>
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={!nextCursor || query.isFetching}
					onClick={() => {
						if (nextCursor)
							setHistories((current) =>
								nextInventoryPage(current, key, nextCursor),
							);
					}}
				>
					{txt("下一页", "Next page")}
				</Button>
			</MailSettingsActions>
		);
	}
	function flags(value: Capabilities) {
		return [
			`${txt("读取", "Read")}: ${value.canRead ? txt("允许", "Allowed") : txt("禁止", "Denied")}`,
			`${txt("发送", "Send")}: ${value.canSend ? txt("允许", "Allowed") : txt("禁止", "Denied")}`,
			`${txt("附件下载", "Download")}: ${value.canDownload ? txt("允许", "Allowed") : txt("禁止", "Denied")}`,
		].join(" · ");
	}
	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>
					{txt("邮件权限盘点", "Mail permission inventory")}
				</CardTitle>
				<CardDescription>
					{txt(
						"迁移前查看现有成员、邮件动作及邮箱授权，作为角色映射依据。",
						"Review members, mail actions and mailbox grants before mapping roles.",
					)}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<Alert>
					<AlertDescription>
						{txt(
							"此页面只读，不安装角色或改变成员及邮箱授权。全局动作资格不代表可以访问他人的邮箱。",
							"This review does not install roles or change member or mailbox grants. Global action eligibility does not grant access to other mailboxes.",
						)}
					</AlertDescription>
				</Alert>
				<MailSettingsActions>
					<Button
						type="button"
						variant="outline"
						disabled={query.isFetching}
						onClick={() => query.refetch()}
					>
						{txt("刷新盘点", "Refresh inventory")}
					</Button>
				</MailSettingsActions>
				{query.isError ? (
					<Alert variant="destructive">
						<AlertDescription>{query.error.message}</AlertDescription>
					</Alert>
				) : !data ? (
					<p>{txt("正在加载…", "Loading…")}</p>
				) : (
					<FieldGroup>
						<p>
							{txt("精细权限", "Granular policy")}:{" "}
							{data.policy.enabled
								? txt("已启用", "Enabled")
								: txt("兼容模式", "Compatibility mode")}{" "}
							· {txt("版本", "Version")}: {data.policy.version}
						</p>
						<MailSettingsList>
							{data.members.items.map((member) => (
								<MailSettingsEntry
									key={member.userId}
									title={member.name}
									description={[
										member.email,
										`${txt("系统角色", "System role")}: ${member.systemRole} · ${member.disabled ? txt("已停用", "Disabled") : txt("正常", "Active")}`,
										`${txt("业务角色", "Business roles")}: ${member.configuredRoles.map((role) => role.name).join("、") || txt("未分配", "Unassigned")}`,
										`${txt("直属部门", "Direct departments")}: ${member.configuredDepartments.map((department) => department.name).join("、") || txt("未分配", "Unassigned")}`,
										`${txt("配置的邮件动作与范围", "Configured mail actions and scopes")}: ${member.configuredMailGrants.map((grant) => `${actionName(grant.action)} (${scopeName(grant.scope)})`).join("、") || txt("无", "None")}`,
										`${txt("全局邮件动作资格", "Global mail action eligibility")}: ${
											member.currentMailActions
												.filter((item) => item.allowed)
												.map((item) => actionName(item.action))
												.join("、") || txt("无", "None")
										}`,
										...(member.missingRoleIds.length
											? [
													`${txt("存在未找到的角色引用", "Missing role references")}: ${member.missingRoleIds.join("、")}`,
												]
											: []),
										...(member.missingDepartmentIds.length
											? [
													`${txt("存在未找到的部门引用", "Missing department references")}: ${member.missingDepartmentIds.join("、")}`,
												]
											: []),
										`${txt("本人持久邮箱记录", "Owned mailbox records")}: ${member.ownedMailboxCount} · ${txt("遗留授权", "Legacy grants")}: ${member.receivedLegacyGrantCount} · ${txt("账户授权", "Account grants")}: ${member.receivedAccountGrantCount}`,
									].join("\n")}
									actions={
										<Button
											type="button"
											size="sm"
											variant="outline"
											disabled={query.isFetching}
											onClick={() => chooseMember(member.userId)}
										>
											{txt("查看邮箱与授权", "Review mailboxes and grants")}
										</Button>
									}
								/>
							))}
						</MailSettingsList>
						{!data.members.items.length ? (
							<p>{txt("没有成员", "No members")}</p>
						) : null}
						{pager("cursor", data.members.nextCursor)}
						{data.detail && data.detail.memberId === memberId ? (
							<InventoryDetail
								detail={data.detail}
								flags={flags}
								pager={pager}
							/>
						) : null}
					</FieldGroup>
				)}
			</CardContent>
		</Card>
	);
}

function InventoryDetail({
	detail,
	flags,
	pager,
}: {
	detail: NonNullable<Inventory["detail"]>;
	flags: (value: Capabilities) => string;
	pager: (key: InventoryCursorKey, nextCursor: string | null) => ReactNode;
}) {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const sections = [
		{
			key: "accountCursor" as const,
			title: txt("本人邮箱账户", "Owned mailbox accounts"),
			page: detail.accounts,
			entries: detail.accounts.items.map((item) => ({
				id: item.id,
				title: item.email,
				description: `${item.provider} · ${item.enabled ? txt("已启用", "Enabled") : txt("已停用", "Disabled")}\n${flags(item.currentCapabilities)}`,
			})),
		},
		{
			key: "googleCursor" as const,
			title: txt("遗留邮箱记录", "Legacy mailbox records"),
			page: detail.legacyMailboxes,
			entries: detail.legacyMailboxes.items.map((item) => ({
				id: item.id,
				title:
					item.recordType === "LEGACY_ZOHO"
						? item.email
						: txt(
								"旧 Google 邮件权限身份（邮箱未核实）",
								"Legacy Google mail identity (mailbox unverified)",
							),
				description: `${item.recordType === "LEGACY_ZOHO" ? txt("原 Zoho 邮箱", "Legacy Zoho mailbox") : txt("身份记录，不作为可操作邮箱", "Identity record, not an operational mailbox")}\n${flags(item.currentCapabilities)}`,
			})),
		},
		{
			key: "legacyGrantCursor" as const,
			title: txt("遗留精细授权", "Legacy granular grants"),
			page: detail.legacyGrants,
			entries: detail.legacyGrants.items.map((item) => ({
				id: item.id,
				title: `${item.owner.email ?? txt("未知成员", "Unknown member")} → ${item.recipient.email ?? txt("未知成员", "Unknown member")}`,
				description: `${txt("配置", "Configured")}: ${flags(item)}\n${item.currentModeActive ? txt("精细权限模式下可作为原邮箱回退授权，独立账户授权优先", "Legacy fallback in granular mode, subject to account overrides") : txt("当前模式不使用此授权", "Not used in current mode")}`,
			})),
		},
		{
			key: "accountGrantCursor" as const,
			title: txt("独立邮箱授权", "Mailbox account grants"),
			page: detail.accountGrants,
			entries: detail.accountGrants.items.map((item) => ({
				id: item.id,
				title: item.account.email,
				description: `${item.owner.email ?? txt("未知成员", "Unknown member")} → ${item.recipient.email ?? txt("未知成员", "Unknown member")}\n${txt("配置", "Configured")}: ${flags(item)}\n${txt("权限与账户配置允许的能力", "Capabilities allowed by grants and account configuration")}: ${flags(item.currentCapabilities)}\n${txt("独立邮箱授权优先于原邮箱共享", "Account grant takes precedence over legacy sharing")}`,
			})),
		},
		{
			key: "legacyShareCursor" as const,
			title: txt("旧共享记录", "Legacy shares"),
			page: detail.legacyShares,
			entries: detail.legacyShares.items.map((item) => ({
				id: item.id,
				title: `${item.owner.email ?? txt("未知成员", "Unknown member")} → ${item.recipient.email ?? txt("未知成员", "Unknown member")}`,
				description: item.effectiveWhenPolicyDisabled
					? txt(
							"兼容模式下可作为原邮箱只读及下载配置，独立账户授权优先",
							"Legacy read/download configuration in compatibility mode, subject to account overrides",
						)
					: txt(
							"精细权限模式下不使用旧共享配置",
							"Legacy share configuration is not used in granular mode",
						),
			})),
		},
	];
	return (
		<FieldGroup>
			<MailSettingsEntry
				title={detail.member.name}
				description={`${detail.member.email}\n${txt("以下为该成员拥有或参与的明确授权", "Explicit grants owned by or involving this member")}`}
				actions={null}
			/>
			{sections.map((section) => (
				<Card key={section.key} variant="settings">
					<CardHeader>
						<CardTitle>{section.title}</CardTitle>
					</CardHeader>
					<CardContent>
						<MailSettingsList>
							{section.entries.map((item) => (
								<MailSettingsEntry
									key={item.id}
									title={item.title}
									description={item.description}
									actions={null}
								/>
							))}
						</MailSettingsList>
						{!section.entries.length ? (
							<p>{txt("没有记录", "No records")}</p>
						) : null}
						{pager(section.key, section.page.nextCursor)}
					</CardContent>
				</Card>
			))}
			<Alert>
				<AlertDescription>
					{txt(
						"未迁移的 Google 身份记录不等于可操作邮箱。当前没有提供自动权限映射或批量应用。",
						"Unmapped Google identity records are not operational mailbox accounts. Automatic role mapping and bulk application are not available.",
					)}
				</AlertDescription>
			</Alert>
		</FieldGroup>
	);
}
