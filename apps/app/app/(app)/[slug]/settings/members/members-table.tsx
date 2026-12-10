"use client";

import OverflowMenuHorizontal from "@carbon/icons-react/es/OverflowMenuHorizontal";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";
import { PersonAvatar } from "@crm/ui/components/person-avatar";
import { Switch } from "@crm/ui/components/switch";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ListSearch } from "@/components/data-table/list-search";
import {
	LocalizedDataTable as DataTable,
	type DataTableColumn,
	type DataTableFacet,
} from "@/components/data-table/localized-data-table";
import { useTableQuery } from "@/components/data-table/use-table-query";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import { formatRelativeTime, type Language } from "@/lib/i18n-core";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { membersSearchParams } from "./members-search-params";
import { useUbuntuAccess } from "./ubuntu-access";

const ROLE_LABEL = {
	owner: "settings.role.owner",
	admin: "settings.role.admin",
	member: "settings.role.member",
} as const satisfies Record<string, TranslationKey>;

type Role = keyof typeof ROLE_LABEL;

type MemberRow = RouterOutputs["workspace"]["members"]["rows"][number];

function columns(
	t: (key: TranslationKey, values?: Record<string, string | number>) => string,
	language: Language,
	canChangeRoles: boolean,
	viewerRole: string | undefined,
	onRename: (member: MemberRow) => void,
	onChangeRole: (member: MemberRow, role: Role) => void,
	pending: boolean,
	externalAccess: {
		state: (member: MemberRow) => boolean | undefined;
		change: (member: MemberRow, enabled: boolean) => void;
		pending: boolean;
	} | null,
	overview?: RouterOutputs["access"]["overview"],
): DataTableColumn<MemberRow>[] {
	const mayRename = (row: MemberRow) =>
		viewerRole === "owner" || (viewerRole === "admin" && row.role === "member");
	const result: DataTableColumn<MemberRow>[] = [
		{
			id: "name",
			header: t("common.name"),
			sortable: true,
			hideable: false,
			width: "w-[34%]",
			cell: (row) => (
				<span className="flex min-w-0 items-center gap-2">
					<PersonAvatar
						size="sm"
						src={row.image}
						name={row.name}
						email={row.email}
					/>
					<span className="min-w-0">
						<span className="block truncate font-medium">{row.name}</span>
						{overview && (
							<span className="block whitespace-normal break-words text-xs text-muted-foreground md:hidden">
								{overview.teams
									.filter((team) =>
										overview.assignments
											.find((item) => item.userId === row.userId)
											?.teamIds.includes(team.id),
									)
									.map((team) => team.name)
									.join(" / ") || "—"}
								{" · "}
								{overview.roles
									.filter((role) =>
										overview.assignments
											.find((item) => item.userId === row.userId)
											?.roleIds.includes(role.id),
									)
									.map((role) => role.name)
									.join(" / ") || "—"}
								{" · "}
								{localizeUiText(language, "主管部门", "Managed departments")}:{" "}
								{overview.teams
									.filter((team) =>
										overview.assignments
											.find((item) => item.userId === row.userId)
											?.managedTeamIds.includes(team.id),
									)
									.map((team) => team.name)
									.join(" / ") || "—"}
							</span>
						)}
					</span>
					{row.isViewer ? (
						<span className="text-muted-foreground text-xs">
							{t("settings.you")}
						</span>
					) : null}
				</span>
			),
		},
		{
			id: "email",
			header: t("common.email"),
			sortable: true,
			width: "w-[32%]",
			hideBelow: "md",
			cell: (row) => (
				<span className="truncate text-muted-foreground">{row.email}</span>
			),
		},
		{
			id: "role",
			header: t("settings.role"),
			sortable: true,
			width: "w-[14%]",
			cell: (row) => (
				<span className="text-muted-foreground">{t(ROLE_LABEL[row.role])}</span>
			),
		},
		{
			id: "joinedAt",
			header: t("settings.joined"),
			label: t("settings.joinedDate"),
			sortable: true,
			align: "right",
			width: "w-[14%]",
			hideBelow: "sm",
			cell: (row) => (
				<span className="text-muted-foreground" suppressHydrationWarning>
					{formatRelativeTime(row.joinedAt, language)}
				</span>
			),
		},
		...(overview
			? ([
					{
						id: "department",
						header: localizeUiText(language, "部门", "Departments"),
						cell: (row) =>
							overview.teams
								.filter((team) =>
									overview.assignments
										.find((item) => item.userId === row.userId)
										?.teamIds.includes(team.id),
								)
								.map((team) => team.name)
								.join(" / ") || "—",
					},
					{
						id: "businessRoles",
						header: localizeUiText(language, "业务角色", "Business roles"),
						cell: (row) =>
							overview.roles
								.filter((role) =>
									overview.assignments
										.find((item) => item.userId === row.userId)
										?.roleIds.includes(role.id),
								)
								.map((role) => role.name)
								.join(" / ") || "—",
					},
					{
						id: "status",
						header: localizeUiText(language, "状态", "Status"),
						cell: (row) =>
							localizeUiText(
								language,
								overview.members.find((item) => item.userId === row.userId)
									?.user.disabledAt
									? "已停用"
									: "启用",
								overview.members.find((item) => item.userId === row.userId)
									?.user.disabledAt
									? "Disabled"
									: "Active",
							),
					},
					{
						id: "managedDepartments",
						header: localizeUiText(language, "主管部门", "Managed departments"),
						cell: (row) =>
							overview.teams
								.filter((team) =>
									overview.assignments
										.find((item) => item.userId === row.userId)
										?.managedTeamIds.includes(team.id),
								)
								.map((team) => team.name)
								.join(" / ") || "—",
					},
				] satisfies DataTableColumn<MemberRow>[])
			: []),
		{
			id: "actions",
			header: <span className="sr-only">{t("settings.actions")}</span>,
			label: t("settings.actions"),
			hideable: false,
			align: "right",
			width: "w-[6%]",
			cell: (row) =>
				canChangeRoles || mayRename(row) ? (
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button variant="ghost" size="icon" disabled={pending}>
								<Icon icon={OverflowMenuHorizontal} />
								<span className="sr-only">
									{row.name} · {t("settings.actions")}
								</span>
							</Button>
						</DropdownMenuTrigger>

						<DropdownMenuContent align="end">
							<DropdownMenuGroup>
								{mayRename(row) && (
									<DropdownMenuItem onSelect={() => onRename(row)}>
										修改姓名
									</DropdownMenuItem>
								)}
								{canChangeRoles &&
									(Object.keys(ROLE_LABEL) as Role[]).map((role) => (
										<DropdownMenuItem
											key={role}
											data-checked={row.role === role}
											onSelect={() => {
												if (row.role === role) return;
												onChangeRole(row, role);
											}}
										>
											{t(ROLE_LABEL[role])}
										</DropdownMenuItem>
									))}
							</DropdownMenuGroup>
						</DropdownMenuContent>
					</DropdownMenu>
				) : null,
		},
	];
	if (externalAccess) {
		const label = localizeUiText(
			language,
			"允许外网访问",
			"Allow external access",
		);
		result.splice(2, 0, {
			id: "externalAccess",
			header: label,
			hideable: false,
			cell: (row) =>
				externalAccess.state(row) === undefined ? (
					<span
						title={localizeUiText(
							language,
							"未取得 Ubuntu 成员权限",
							"Ubuntu member access unavailable",
						)}
					>
						—
					</span>
				) : (
					<Switch
						aria-label={`${row.name} · ${label}`}
						checked={externalAccess.state(row) === true}
						disabled={externalAccess.pending}
						onCheckedChange={(enabled) => externalAccess.change(row, enabled)}
					/>
				),
		});
	}
	if (!overview) return result;
	const widths: Record<string, string> = {
		name: "w-auto md:w-[18%]",
		externalAccess: "w-24",
		email: "w-[22%]",
		role: "w-[8%]",
		department: "w-[12%]",
		businessRoles: "w-[14%]",
		status: "w-20 md:w-[8%]",
		managedDepartments: "w-[12%]",
		actions: "w-16 md:w-[6%]",
	};
	return result
		.filter((column) => column.id !== "joinedAt")
		.map((column) => ({
			...column,
			width: widths[column.id],
			hideBelow: [
				"role",
				"department",
				"businessRoles",
				"managedDepartments",
			].includes(column.id)
				? "md"
				: column.hideBelow,
		}));
}

export function MembersTable({ ubuntuViewer }: { ubuntuViewer?: string }) {
	const { language, t } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const { query, input } = useTableQuery(membersSearchParams);
	const access = useAccess();
	const isAdmin = ["owner", "admin"].includes(
		access.permission?.systemRole ?? "",
	);
	const overview = useQuery({
		...trpc.access.overview.queryOptions(),
		enabled: isAdmin,
	});

	const workspace = useQuery(trpc.workspace.get.queryOptions());
	const useAuthority = Boolean(ubuntuViewer && isAdmin);
	const ubuntu = useUbuntuAccess(useAuthority, ubuntuViewer);
	const members = useQuery({
		...trpc.workspace.members.queryOptions(input),
		placeholderData: (previous) => previous,
	});

	const setRole = useMutation(
		trpc.workspace.setMemberRole.mutationOptions({
			onSuccess: async () => {
				await cache.workspace();
				toast.success(t("settings.roleChanged"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const [renaming, setRenaming] = useState<MemberRow | null>(null);
	const [name, setName] = useState("");
	const rename = useMutation(
		trpc.access.renameAccount.mutationOptions({
			onSuccess: async () => {
				setRenaming(null);
				await cache.everything();
				toast.success("姓名已保存");
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const facetCounts = members.data?.facetCounts;
	const setExternalAccess = useMutation(
		trpc.workspace.setExternalAccess.mutationOptions({
			onSuccess: async () => {
				await cache.workspace();
				toast.success(
					localizeUiText(
						language,
						"外网访问权限已更新",
						"External access updated",
					),
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const facets: DataTableFacet[] = [
		{
			id: "role",
			label: t("settings.role"),
			options: (Object.keys(ROLE_LABEL) as Role[])
				.map((role) => ({ value: role, label: t(ROLE_LABEL[role]) }))
				.filter((option) => (facetCounts?.role?.[option.value] ?? 0) > 0),
		},
	];

	if (members.isError)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{members.error.data?.code === "FORBIDDEN"
						? localizeUiText(
								language,
								"当前角色没有查看成员目录的权限。",
								"Your role cannot view the member directory.",
							)
						: members.error.message}
				</AlertDescription>
			</Alert>
		);
	return (
		<>
			{ubuntu.panel}
			<Dialog
				open={!!renaming}
				onOpenChange={(open) => {
					if (!open && !rename.isPending) setRenaming(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>修改姓名</DialogTitle>
					</DialogHeader>
					<form
						onSubmit={(event) => {
							event.preventDefault();
							if (renaming && name.trim() && !rename.isPending)
								rename.mutate({ userId: renaming.userId, name: name.trim() });
						}}
					>
						<label htmlFor="member-new-name">姓名（{renaming?.email}）</label>
						<Input
							id="member-new-name"
							required
							maxLength={100}
							value={name}
							onChange={(event) => setName(event.target.value)}
						/>
						<Button type="submit" disabled={!name.trim() || rename.isPending}>
							保存姓名
						</Button>
					</form>
				</DialogContent>
			</Dialog>
			<DataTable
				density="settings"
				query={query}
				search={<ListSearch placeholder={t("settings.memberSearch")} />}
				columns={columns(
					t,
					language,
					workspace.data?.canChangeRoles ?? false,
					access.permission?.systemRole,
					(member) => {
						setName(member.name);
						setRenaming(member);
					},
					(member, role) => setRole.mutate({ memberId: member.id, role }),
					setRole.isPending,
					useAuthority
						? {
								state: (member) =>
									ubuntu.entries.get(member.email.toLowerCase())
										?.externalAccessAllowed,
								change: (member, enabled) => {
									const target = ubuntu.entries.get(member.email.toLowerCase());
									if (target) ubuntu.change(target.id, enabled);
								},
								pending: ubuntu.pending,
							}
						: workspace.data?.canManageExternalAccess
							? {
									state: (member) => member.externalAccessAllowed,
									change: (member, enabled) =>
										setExternalAccess.mutate({ memberId: member.id, enabled }),
									pending: setExternalAccess.isPending,
								}
							: null,
					isAdmin && !overview.isError ? overview.data : undefined,
				)}
				rows={members.data?.rows ?? []}
				total={members.data?.total ?? 0}
				facetCounts={facetCounts}
				facets={facets}
				getRowId={(row) => row.id}
				loading={members.isFetching}
				empty={t("settings.memberEmpty")}
			/>
		</>
	);
}
