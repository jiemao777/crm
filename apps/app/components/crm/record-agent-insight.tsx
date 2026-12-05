"use client";

import { Button } from "@crm/ui/components/button";
import { RecordInsight } from "@crm/ui/components/record-insight";
import { useQuery } from "@tanstack/react-query";
import { conversationOf } from "eve/client";
import Link from "next/link";
import { useConversations } from "@/components/crm/agent-conversations";
import { type AgentRecord, recordFilter } from "@/lib/agent-record";
import { archivedEvents, eventsOf, loadThread } from "@/lib/agent-session";
import { useLanguage } from "@/lib/i18n";
import { recordHref } from "@/lib/record-href";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useWorkspaceSlug } from "@/lib/use-workspace-url";

export function RecordAgentInsight({
	record,
	brief,
	onOpen,
}: {
	record: AgentRecord;
	brief?: {
		narrative: string;
		refreshedAt: string;
		sourceUrl?: string | null;
	} | null;
	onOpen?: () => void;
}) {
	const { language, locale } = useLanguage();
	const translate = (zh: string, en: string) =>
		localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const slug = useWorkspaceSlug();
	const conversations = useConversations(recordFilter(record));
	const conversation = conversations.data?.[0];
	const archive = useQuery({
		...trpc.conversations.events.queryOptions({ id: conversation?.id ?? "" }),
		enabled: Boolean(conversation),
		staleTime: 30000,
	});
	const thread = useQuery({
		queryKey: [
			"record-insight",
			record.kind,
			record.id,
			conversation?.sessionId,
		],
		enabled: Boolean(conversation) && archive.isSuccess,
		staleTime: 30000,
		queryFn: ({ signal }) =>
			loadThread(
				conversation?.sessionId ?? "",
				{ [`x-crm-${record.kind}`]: record.id },
				archivedEvents(
					(archive.data as unknown as readonly unknown[] | undefined) ?? [],
				),
				signal,
			),
	});
	const projection = conversationOf(eventsOf(thread.data));
	const latestReply = [...projection.messages]
		.reverse()
		.find(
			(message) =>
				message.role === "assistant" &&
				message.parts.some((part) => part.type === "text" && part.text.trim()),
		);
	const response = latestReply?.parts
		.flatMap((part) => (part.type === "text" ? [part.text] : []))
		.join("\n")
		.trim();
	const text = response || brief?.narrative;
	const failed = conversations.isError || archive.isError || thread.isError;
	const pending =
		!failed &&
		(conversations.isPending ||
			Boolean(conversation && (archive.isPending || thread.isPending)));
	const at = response ? conversation?.lastMessageAt : brief?.refreshedAt;
	const list =
		record.kind === "company"
			? "/companies"
			: record.kind === "contact"
				? "/contacts"
				: "/deals";
	const href = `${recordHref(slug, list, record.kind, record.id)}&tab=agent${response && conversation ? `&thread=${encodeURIComponent(conversation.id)}` : ""}`;
	const label = translate("打开 AI 助手", "Open AI assistant");
	return (
		<RecordInsight
			title={translate("AI 摘要与建议", "AI summary & advice")}
			pending={pending}
			summary={
				text ||
				(failed
					? translate(
							"暂时无法读取已保存的建议，可打开助手查看。",
							"Saved advice is unavailable. Open the assistant to check.",
						)
					: translate(
							"尚无已保存的 AI 摘要。打开助手，结合客户资料整理跟进建议。",
							"No saved AI summary yet. Open the assistant to review the record and plan a follow-up.",
						))
			}
			fullText={text}
			expandLabel={translate("展开已保存内容", "Expand saved content")}
			meta={
				at
					? translate("更新于 ", "Updated ") +
						new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
							new Date(at),
						)
					: undefined
			}
			action={
				onOpen ? (
					<Button variant="link" size="sm" onClick={onOpen}>
						{label}
					</Button>
				) : (
					<Button variant="link" size="sm" asChild>
						<Link href={href}>{label}</Link>
					</Button>
				)
			}
		/>
	);
}
