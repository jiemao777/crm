"use client";

import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@crm/ui/components/accordion";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { MailReadOnlyRow } from "@crm/ui/components/mail-read-only-list";
import {
	useInfiniteQuery,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";

type GroupInput = RouterInputs["mailSubordinates"]["groups"];
type Members = RouterOutputs["mailSubordinates"]["members"]["members"];
type Group = RouterOutputs["mailSubordinates"]["groups"]["groups"][number];

export type RecentNavigationRow = { id: string; subordinateId: string };

type Props = {
	input: GroupInput;
	members: Members;
	zh: boolean;
	threadId: string | null;
	detailOwnerId: string | null;
	onOpen: (
		ownerId: string,
		threadId: string,
		rows?: RecentNavigationRow[],
	) => void;
};

function MemberThreads({
	input,
	group,
	members,
	zh,
	threadId,
	detailOwnerId,
	onOpen,
}: Props & { group: Group }) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const list = useInfiniteQuery(
		trpc.mailSubordinates.threads.infiniteQueryOptions(
			{
				...input,
				subordinateId: group.subordinateId,
				mailboxAccountIds: group.mailboxAccountIds,
				limit: 50,
			},
			{
				getNextPageParam: (last) => last.nextCursor ?? undefined,
				enabled: group.messageCount > 0,
				retry: false,
			},
		),
	);
	const time = new Intl.DateTimeFormat(localeFor(language), {
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		timeZone: input.recentTimeZone,
	});
	const member = members.find((row) => row.id === group.subordinateId);
	return (
		<>
			{(group.messageCount === 0 ||
				(list.isSuccess &&
					!list.data.pages.some((page) => page.threads.length))) && (
				<p className="subordinate-recent-empty">
					{member?.name || member?.email}
					{zh
						? localizeUiText(language, " 最近暂无往来邮件")
						: " has no recent correspondence"}
				</p>
			)}
			{list.isPending && group.messageCount > 0 && (
				<p>
					{zh ? localizeUiText(language, "正在读取邮件…") : "Loading mail…"}
				</p>
			)}
			{list.isError && (
				<Alert variant="destructive">
					<AlertDescription>{list.error.message}</AlertDescription>
					<Button variant="outline" onClick={() => void list.refetch()}>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			)}
			{!list.isError &&
				list.data?.pages
					.flatMap((page) => page.threads)
					.map((row) => (
						<MailReadOnlyRow
							ref={(node) => {
								if (
									row.id === threadId &&
									group.subordinateId === detailOwnerId
								)
									node?.scrollIntoView({ block: "nearest" });
							}}
							key={`${group.subordinateId}-${row.id}`}
							selected={
								row.id === threadId && group.subordinateId === detailOwnerId
							}
							owner={
								row.latest.direction === "OUTBOUND" &&
								row.latest.recipients.length
									? row.latest.recipients
											.map((recipient) => recipient.name || recipient.email)
											.join(", ")
									: row.latest.fromName || row.latest.fromEmail
							}
							correspondent={
								row.company?.name ||
								(row.latest.direction === "OUTBOUND"
									? row.latest.recipients
											.map((recipient) => recipient.email)
											.join(", ")
									: row.latest.fromEmail)
							}
							snippet={row.latest.snippet ?? ""}
							subject={
								row.subject ||
								(zh ? localizeUiText(language, "无主题") : "No subject")
							}
							date={time.format(new Date(row.lastMessageAt))}
							onClick={() => onOpen(group.subordinateId, row.id)}
						/>
					))}
			{!list.isError && list.hasNextPage && (
				<Button
					variant="outline"
					disabled={list.isFetchingNextPage}
					onClick={() => void list.fetchNextPage()}
				>
					{zh ? localizeUiText(language, "加载更多") : "Load more"}
				</Button>
			)}
		</>
	);
}

function RecentGroupList(props: Props & { groups: Group[] }) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const openMessage = (ownerId: string, threadId: string) => {
		const rows = props.groups.flatMap((group) => {
			const options = trpc.mailSubordinates.threads.infiniteQueryOptions(
				{
					...props.input,
					subordinateId: group.subordinateId,
					mailboxAccountIds: group.mailboxAccountIds,
					limit: 50,
				},
				{ getNextPageParam: (last) => last.nextCursor ?? undefined },
			);
			const state = queryClient.getQueryState(options.queryKey);
			if (state?.status !== "success") return [];
			const data = queryClient.getQueryData(options.queryKey);
			return (
				data?.pages.flatMap((page) =>
					page.threads.map((row) => ({
						id: row.id,
						subordinateId: group.subordinateId,
					})),
				) ?? []
			);
		});
		props.onOpen(ownerId, threadId, rows);
	};
	const { language } = useLanguage();
	const [open, setOpen] = useState(() =>
		props.groups.map((group) => group.subordinateId),
	);
	const [lastOpened, setLastOpened] = useState("");
	const selected = `${props.detailOwnerId}:${props.threadId}`;
	if (props.threadId && props.detailOwnerId && selected !== lastOpened) {
		setLastOpened(selected);
		if (!open.includes(props.detailOwnerId))
			setOpen([...open, props.detailOwnerId]);
	}
	return (
		<>
			<Button
				variant="outline"
				onClick={() =>
					setOpen(
						open.length ? [] : props.groups.map((group) => group.subordinateId),
					)
				}
			>
				{props.zh
					? open.length
						? localizeUiText(language, "全部收起")
						: localizeUiText(language, "全部展开")
					: open.length
						? "Collapse all"
						: "Expand all"}
			</Button>
			<Accordion type="multiple" value={open} onValueChange={setOpen}>
				{props.groups.map((group) => (
					<AccordionItem key={group.subordinateId} value={group.subordinateId}>
						<AccordionTrigger>
							{props.members.find((member) => member.id === group.subordinateId)
								?.name ||
								props.members.find(
									(member) => member.id === group.subordinateId,
								)?.email ||
								group.subordinateId}
							{props.zh
								? localizeUiText(language, {
										parts: [" (", " 封)"],
										values: [group.messageCount],
									})
								: ` (${group.messageCount} messages)`}
						</AccordionTrigger>
						<AccordionContent>
							<MemberThreads {...props} group={group} onOpen={openMessage} />
						</AccordionContent>
					</AccordionItem>
				))}
			</Accordion>
		</>
	);
}

export function SubordinateRecentGroups(props: Props) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const counts = useQuery(
		trpc.mailSubordinates.groups.queryOptions(props.input),
	);
	const groups = counts.data?.groups ?? [];
	return (
		<section
			className="subordinate-recent-groups"
			aria-label={
				props.zh
					? localizeUiText(language, "最近往来")
					: "Recent correspondence"
			}
		>
			{counts.isPending && (
				<p>
					{props.zh
						? localizeUiText(language, "正在读取分组计数…")
						: "Loading group counts…"}
				</p>
			)}
			{counts.isError && (
				<Alert variant="destructive">
					<AlertDescription>{counts.error.message}</AlertDescription>
					<Button variant="outline" onClick={() => void counts.refetch()}>
						{props.zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			)}
			{counts.isSuccess && !groups.length && (
				<p>{props.zh ? localizeUiText(language, "没有邮件") : "No mail"}</p>
			)}
			{counts.isSuccess && groups.length > 0 && (
				<>
					<RecentGroupList
						key={JSON.stringify([
							props.input,
							groups.map((group) => group.subordinateId),
						])}
						{...props}
						groups={groups}
					/>
				</>
			)}
		</section>
	);
}
