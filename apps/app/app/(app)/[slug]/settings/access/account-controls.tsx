"use client";

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Field,
	FieldDescription,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";

type Overview = RouterOutputs["access"]["overview"];
type Member = Overview["members"][number];

const MIN_PASSWORD = 8;

export function CreateAccountCard({
	overview,
	refresh,
}: {
	overview: Overview;
	refresh: () => Promise<unknown>;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const id = useId();
	const [email, setEmail] = useState("");
	const [name, setName] = useState("");
	const [password, setPassword] = useState("");
	const [selectedRoles, setRoleIds] = useState<string[]>(
		["access-sales", "access-public-reader"].filter((id) =>
			overview.roles.some((role) => role.id === id && !role.hidden),
		),
	);
	const [teamIds, setTeamIds] = useState<string[]>([]);
	const create = useMutation(
		trpc.access.createAccount.mutationOptions({
			onSuccess: async (result) => {
				setEmail("");
				setName("");
				setPassword("");
				await refresh();
				toast.success(
					localizeUiText(
						language,
						{
							parts: ["已创建账号 ", "，请把初始密码告知本人"],
							values: [result.email],
						},
						`Account ${result.email} created. Share the initial password with them.`,
					),
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const toggle = (values: string[], value: string, checked: boolean) =>
		checked
			? [...new Set([...values, value])]
			: values.filter((entry) => entry !== value);
	const roleIds = selectedRoles.filter((id) =>
		overview.roles.some((role) => role.id === id && !role.hidden),
	);
	const needsRole = !!overview.policy && !roleIds.length;
	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>{text("新建账号", "Create account")}</CardTitle>
				<CardDescription>
					{text(
						"直接创建可用邮箱和密码登录的成员账号，不受登录白名单限制。请把初始密码单独告知本人，并提醒其登录后修改。",
						"Creates a member who signs in with email and password, independent of the sign-in allow-list. Share the initial password privately and ask them to change it after signing in.",
					)}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<div className="flex flex-col gap-4">
					<Field>
						<FieldLabel htmlFor={`${id}-email`}>
							{text("登录邮箱", "Sign-in email")}
						</FieldLabel>
						<Input
							id={`${id}-email`}
							type="email"
							autoComplete="off"
							value={email}
							onChange={(event) => setEmail(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-name`}>
							{text("姓名", "Name")}
						</FieldLabel>
						<Input
							id={`${id}-name`}
							autoComplete="off"
							value={name}
							onChange={(event) => setName(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-password`}>
							{text("初始密码", "Initial password")}
						</FieldLabel>
						<Input
							id={`${id}-password`}
							type="password"
							autoComplete="new-password"
							value={password}
							onChange={(event) => setPassword(event.target.value)}
						/>
						<FieldDescription>
							{text("至少 8 位。", "At least 8 characters.")}
						</FieldDescription>
					</Field>
					<FieldSet>
						<FieldLegend variant="label">
							{text("业务角色", "Roles")}
						</FieldLegend>
						<div className="flex flex-wrap gap-4">
							{overview.roles
								.filter((role) => !role.hidden)
								.map((role) => (
									<label
										key={role.id}
										htmlFor={`${id}-role-${role.id}`}
										className="flex items-center gap-2"
									>
										<Checkbox
											id={`${id}-role-${role.id}`}
											checked={roleIds.includes(role.id)}
											onCheckedChange={(checked) =>
												setRoleIds(toggle(roleIds, role.id, checked === true))
											}
										/>
										{role.name}
									</label>
								))}
						</div>
					</FieldSet>
					{overview.teams.length ? (
						<FieldSet>
							<FieldLegend variant="label">
								{text("所属部门／团队", "Teams")}
							</FieldLegend>
							<div className="flex flex-wrap gap-4">
								{overview.teams.map((team) => (
									<label
										key={team.id}
										htmlFor={`${id}-team-${team.id}`}
										className="flex items-center gap-2"
									>
										<Checkbox
											id={`${id}-team-${team.id}`}
											checked={teamIds.includes(team.id)}
											onCheckedChange={(checked) =>
												setTeamIds(toggle(teamIds, team.id, checked === true))
											}
										/>
										{team.name}
									</label>
								))}
							</div>
						</FieldSet>
					) : null}
					<div>
						<Button
							disabled={
								!email.trim() ||
								!name.trim() ||
								password.length < MIN_PASSWORD ||
								needsRole ||
								create.isPending
							}
							onClick={() =>
								create.mutate({ email, name, password, roleIds, teamIds })
							}
						>
							{text("创建账号", "Create account")}
						</Button>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}

export function MemberAccountControls({
	member,
	overview,
	viewerId,
	viewerRole,
	refresh,
}: {
	member: Member;
	overview: Overview;
	viewerId: string | undefined;
	viewerRole: string | undefined;
	refresh: () => Promise<unknown>;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const cache = useCrmCache();
	const id = useId();
	const [password, setPassword] = useState("");
	const [targetUserId, setTargetUserId] = useState("");
	const [transferring, setTransferring] = useState(false);
	const [confirmingDelete, setConfirmingDelete] = useState(false);
	const mayReset =
		!!viewerId &&
		viewerId !== member.userId &&
		(viewerRole === "owner" || member.role === "member");
	const owned = useQuery(
		trpc.access.ownedCustomers.queryOptions({ userId: member.userId }),
	);
	const remove = useMutation(
		trpc.access.deleteAccount.mutationOptions({
			onSuccess: async () => {
				setConfirmingDelete(false);
				await Promise.all([refresh(), cache.workspace()]);
				toast.success(
					text(
						"账号已删除，业务历史已保留",
						"Account removed. Business history retained.",
					),
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const reset = useMutation(
		trpc.access.resetPassword.mutationOptions({
			onSuccess: async () => {
				setPassword("");
				await refresh();
				toast.success(
					text(
						"密码已重置，该成员已被登出，请把新密码告知本人",
						"Password reset. They have been signed out; share the new password with them.",
					),
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const transfer = useMutation(
		trpc.customerOwnership.transfer.mutationOptions(),
	);
	const targets = overview.members.filter(
		(entry) => entry.userId !== member.userId && !entry.user.disabledAt,
	);
	async function transferAll() {
		if (!targetUserId || transferring) return;
		setTransferring(true);
		let moved = 0;
		try {
			for (;;) {
				const batch = await queryClient.fetchQuery({
					...trpc.access.ownedCustomers.queryOptions({ userId: member.userId }),
					staleTime: 0,
				});
				if (!batch.companyIds.length) break;
				const companies = await queryClient.fetchQuery({
					...trpc.customerOwnership.prepare.queryOptions({
						mode: "TRANSFER",
						companyIds: batch.companyIds,
					}),
					staleTime: 0,
				});
				const result = await transfer.mutateAsync({
					requestId: crypto.randomUUID(),
					mode: "TRANSFER",
					targetUserId,
					companies,
					sharing: { orders: false, mail: false, calendar: false },
				});
				if (!result.updated) break;
				moved += result.updated;
			}
			toast.success(
				localizeUiText(
					language,
					{ parts: ["已移交 ", " 个客户"], values: [moved] },
					`Transferred ${moved} customers`,
				),
			);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		} finally {
			setTransferring(false);
			await Promise.all([owned.refetch(), cache.company()]);
		}
	}
	return (
		<div className="flex flex-col gap-4">
			{mayReset ? (
				<>
					<Button
						variant="destructive"
						disabled={
							remove.isPending ||
							owned.isPending ||
							owned.isError ||
							!!owned.data?.total ||
							transferring
						}
						onClick={() => setConfirmingDelete(true)}
					>
						{text("删除账号", "Delete account")}
					</Button>
					<AlertDialog
						open={confirmingDelete}
						onOpenChange={setConfirmingDelete}
					>
						<AlertDialogContent>
							<AlertDialogHeader>
								<AlertDialogTitle>
									{text("删除此账号？", "Delete this account?")}
								</AlertDialogTitle>
								<AlertDialogDescription>
									{text(
										"删除后该成员将立即退出，不能再登录，业务历史保留。名下私海客户须先移交。",
										"The member will be signed out and lose sign-in access. Business history is retained. Transfer private customers first.",
									)}
								</AlertDialogDescription>
							</AlertDialogHeader>
							<AlertDialogFooter>
								<AlertDialogCancel disabled={remove.isPending}>
									{text("取消", "Cancel")}
								</AlertDialogCancel>
								<AlertDialogAction
									variant="destructive"
									disabled={remove.isPending}
									onClick={(event) => {
										event.preventDefault();
										if (!remove.isPending)
											remove.mutate({ userId: member.userId });
									}}
								>
									{text("删除账号", "Delete account")}
								</AlertDialogAction>
							</AlertDialogFooter>
						</AlertDialogContent>
					</AlertDialog>
				</>
			) : null}
			{mayReset ? (
				<Field>
					<FieldLabel htmlFor={`${id}-reset`}>
						{text("重置登录密码", "Reset sign-in password")}
					</FieldLabel>
					<div className="flex flex-wrap gap-2">
						<Input
							id={`${id}-reset`}
							type="password"
							autoComplete="new-password"
							value={password}
							onChange={(event) => setPassword(event.target.value)}
						/>
						<Button
							variant="outline"
							disabled={password.length < MIN_PASSWORD || reset.isPending}
							onClick={() => reset.mutate({ userId: member.userId, password })}
						>
							{text("重置密码", "Reset password")}
						</Button>
					</div>
					<FieldDescription>
						{text(
							"至少 8 位。重置后该成员会被登出。",
							"At least 8 characters. They will be signed out.",
						)}
					</FieldDescription>
				</Field>
			) : null}
			<Field>
				<FieldLabel htmlFor={`${id}-transfer`}>
					{owned.isPending
						? text("正在读取名下客户…", "Loading owned customers…")
						: owned.isError
							? text("名下客户读取失败", "Could not load owned customers")
							: localizeUiText(
									language,
									{
										parts: ["名下私海客户 ", " 个"],
										values: [owned.data.total],
									},
									`${owned.data.total} private customers owned`,
								)}
				</FieldLabel>
				{owned.data?.total ? (
					<div className="flex flex-wrap gap-2">
						<Select value={targetUserId} onValueChange={setTargetUserId}>
							<SelectTrigger id={`${id}-transfer`}>
								<SelectValue
									placeholder={text("选择接收人", "Choose who receives them")}
								/>
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									{targets.map((entry) => (
										<SelectItem key={entry.userId} value={entry.userId}>
											{entry.user.name} · {entry.user.email}
										</SelectItem>
									))}
								</SelectGroup>
							</SelectContent>
						</Select>
						<Button
							variant="outline"
							disabled={!targetUserId || transferring}
							onClick={() => void transferAll()}
						>
							{text("全部移交", "Transfer all")}
						</Button>
					</div>
				) : null}
				{member.user.disabledAt && owned.data?.total ? (
					<FieldDescription>
						{text(
							"该账号已停用，请把名下客户移交给在职成员。",
							"This account is disabled; transfer its customers to an active member.",
						)}
					</FieldDescription>
				) : null}
			</Field>
		</div>
	);
}
