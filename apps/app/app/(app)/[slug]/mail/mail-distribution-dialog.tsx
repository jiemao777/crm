"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, CopyPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export function MailDistributionDialog({ messageId }: { messageId: string }) {
	const [open, setOpen] = useState(false);
	const { language } = useLanguage();
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<Button
					size="icon-sm"
					variant="ghost"
					title={localizeUiText(language, "分发", "Distribute")}
					aria-label={localizeUiText(language, "分发", "Distribute")}
				>
					<CopyPlus />
				</Button>
			</DialogTrigger>
			{open ? (
				<DistributionPicker
					messageId={messageId}
					close={() => setOpen(false)}
				/>
			) : null}
		</Dialog>
	);
}

function DistributionPicker({
	messageId,
	close,
}: {
	messageId: string;
	close: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const txt = (zh: string, en: string) => localizeUiText(language, zh, en);
	const options = useQuery(
		trpc.mailSharing.distributionOptions.queryOptions({ messageId }),
	);
	const [search, setSearch] = useState("");
	const [selected, setSelected] = useState<string[]>([]);
	const [expanded, setExpanded] = useState<string[]>(["root"]);
	const distribute = useMutation(
		trpc.mailSharing.grantMessage.mutationOptions({
			onSuccess: async (result) => {
				await client.invalidateQueries(trpc.mailSharing.pathFilter());
				toast.success(
					result.delivered
						? txt(
								`已分发给 ${result.delivered} 位成员`,
								`Distributed to ${result.delivered} members`,
							)
						: txt(
								"所选成员已收到此邮件",
								"The selected members already received this message",
							),
				);
				close();
			},
			onError: () => {
				void options.refetch();
			},
		}),
	);
	const members = options.data?.members ?? [];
	const teams = options.data?.teams ?? [];
	const query = search.trim().toLocaleLowerCase();
	const matches = (member: (typeof members)[number]) =>
		!query ||
		`${member.name} ${member.email ?? ""}`.toLocaleLowerCase().includes(query);
	const eligible = (ids: string[]) =>
		ids.filter(
			(id) => !members.find((member) => member.id === id)?.distributed,
		);
	function toggle(ids: string[], checked: boolean) {
		const available = eligible(ids);
		setSelected((current) =>
			checked
				? [...new Set([...current, ...available])]
				: current.filter((id) => !available.includes(id)),
		);
	}
	function selection(ids: string[]) {
		const available = eligible(ids);
		const count = available.filter((id) => selected.includes(id)).length;
		return count && count === available.length
			? true
			: count
				? ("indeterminate" as const)
				: false;
	}
	function person(member: (typeof members)[number]) {
		return (
			<div
				key={member.id}
				className="flex h-9 min-w-0 items-center gap-2 pl-6 text-xs"
			>
				<Checkbox
					aria-label={`${member.name} ${member.email ?? ""}`}
					checked={selected.includes(member.id)}
					disabled={member.distributed || distribute.isPending}
					onCheckedChange={(checked) => toggle([member.id], checked === true)}
				/>
				<span className="shrink-0">{member.name}</span>
				<span
					className="min-w-0 flex-1 truncate text-muted-foreground"
					title={member.email ?? undefined}
				>
					{member.email ?? txt("未绑定邮箱", "No mailbox connected")}
				</span>
				{member.distributed ? (
					<span className="shrink-0 text-muted-foreground">
						{txt("已分发", "Distributed")}
					</span>
				) : null}
			</div>
		);
	}
	function department(
		teamId: string,
		ancestors: string[] = [],
	): React.ReactNode {
		const team = teams.find((entry) => entry.id === teamId);
		if (!team || ancestors.includes(teamId)) return null;
		const lineage = [...ancestors, teamId];
		const descendants = (id: string, visited: string[] = []): string[] =>
			visited.includes(id)
				? []
				: [
						id,
						...teams
							.filter((entry) => entry.parentId === id)
							.flatMap((entry) => descendants(entry.id, [...visited, id])),
					];
		const ids = descendants(teamId);
		const matching = members.filter(
			(member) =>
				member.teamIds.some((id) => ids.includes(id)) && matches(member),
		);
		if (!matching.length) return null;
		const isOpen = !!query || expanded.includes(teamId);
		return (
			<div key={teamId} className="pl-4">
				<div className="flex h-9 items-center gap-2 text-xs">
					<button
						type="button"
						aria-label={`${isOpen ? txt("折叠", "Collapse") : txt("展开", "Expand")} ${team.name}`}
						onClick={() =>
							setExpanded((current) =>
								current.includes(teamId)
									? current.filter((id) => id !== teamId)
									: [...current, teamId],
							)
						}
					>
						{isOpen ? (
							<ChevronDown className="size-3.5" />
						) : (
							<ChevronRight className="size-3.5" />
						)}
					</button>
					<Checkbox
						aria-label={team.name}
						checked={selection(matching.map((member) => member.id))}
						disabled={
							distribute.isPending ||
							!eligible(matching.map((member) => member.id)).length
						}
						onCheckedChange={(checked) =>
							toggle(
								matching.map((member) => member.id),
								checked === true,
							)
						}
					/>
					<span>{team.name}</span>
				</div>
				{isOpen ? (
					<div>
						{members
							.filter(
								(member) => member.teamIds.includes(teamId) && matches(member),
							)
							.map(person)}
						{teams
							.filter((entry) => entry.parentId === teamId)
							.map((entry) => department(entry.id, lineage))}
					</div>
				) : null}
			</div>
		);
	}
	const visible = members.filter(matches);
	return (
		<DialogContent className="sm:max-w-[520px]">
			<DialogHeader>
				<DialogTitle>
					{txt("选择分发成员", "Select distribution members")}
				</DialogTitle>
				<DialogDescription>
					{txt(
						"将当前这封邮件及附件分发到成员的本地收件箱。",
						"Deliver this message and its attachments to the members’ local inboxes.",
					)}
				</DialogDescription>
			</DialogHeader>
			<Input
				placeholder={txt("昵称/邮箱", "Name / email")}
				aria-label={txt("昵称/邮箱", "Name / email")}
				value={search}
				onChange={(event) => setSearch(event.target.value)}
			/>
			<div
				className="h-64 overflow-auto rounded-sm border p-2"
				data-slot="mail-distribution-members"
			>
				{options.isPending ? (
					<p className="p-3 text-xs">{txt("加载中…", "Loading…")}</p>
				) : options.isError ? (
					<p role="alert" className="p-3 text-xs text-destructive">
						{options.error.message}
					</p>
				) : visible.length ? (
					<div>
						<div className="flex h-9 items-center gap-2 text-xs">
							<button
								type="button"
								aria-label={txt(
									"展开或折叠我的企业",
									"Expand or collapse my organization",
								)}
								onClick={() =>
									setExpanded((current) =>
										current.includes("root")
											? current.filter((id) => id !== "root")
											: [...current, "root"],
									)
								}
							>
								{query || expanded.includes("root") ? (
									<ChevronDown className="size-3.5" />
								) : (
									<ChevronRight className="size-3.5" />
								)}
							</button>
							<Checkbox
								aria-label={txt("选择我的企业", "Select my organization")}
								checked={selection(visible.map((member) => member.id))}
								disabled={
									distribute.isPending ||
									!eligible(visible.map((member) => member.id)).length
								}
								onCheckedChange={(checked) =>
									toggle(
										visible.map((member) => member.id),
										checked === true,
									)
								}
							/>
							<span>{txt("我的企业", "My organization")}</span>
						</div>
						{query || expanded.includes("root") ? (
							<div>
								{teams
									.filter(
										(team) =>
											!team.parentId ||
											!teams.some((entry) => entry.id === team.parentId),
									)
									.map((team) => department(team.id))}
								{visible
									.filter(
										(member) =>
											!member.teamIds.some((id) =>
												teams.some((team) => team.id === id),
											),
									)
									.map(person)}
							</div>
						) : null}
					</div>
				) : (
					<p className="p-3 text-xs text-muted-foreground">
						{txt("没有匹配的可分发成员", "No matching members")}
					</p>
				)}
			</div>
			<p className="text-xs text-muted-foreground">
				{txt(
					"成员无需绑定邮箱即可在 CRM 查看并下载附件。",
					"Members can read and download attachments in CRM without a connected mailbox.",
				)}
				{selected.length
					? ` · ${txt("已选", "Selected")} ${selected.length}`
					: ""}
			</p>
			{distribute.error ? (
				<p role="alert" className="text-xs text-destructive">
					{distribute.error.message}
				</p>
			) : null}
			<DialogFooter>
				<Button
					variant="outline"
					onClick={close}
					disabled={distribute.isPending}
				>
					{txt("取消", "Cancel")}
				</Button>
				<Button
					disabled={
						!selected.length ||
						options.isError ||
						options.isFetching ||
						distribute.isPending
					}
					onClick={() =>
						distribute.mutate({
							messageId,
							recipients: members
								.filter(
									(member) =>
										selected.includes(member.id) && !member.distributed,
								)
								.map((member) => ({
									userId: member.id,
									mailboxId: member.mailboxId,
								})),
						})
					}
				>
					{txt("确定", "Confirm")}
				</Button>
			</DialogFooter>
		</DialogContent>
	);
}
