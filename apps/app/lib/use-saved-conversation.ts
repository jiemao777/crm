"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ClientSessionState } from "eve/client";
import { useRef } from "react";
import { toast } from "sonner";
import type { Conversation } from "@/components/crm/agent-conversations";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export type ConversationRecord = {
	contactId?: string;
	companyId?: string;
	dealId?: string;
};

export function useSavedConversation({
	record,
	conversation,
	opening,
}: {
	record: ConversationRecord;
	conversation: Conversation | null;
	opening: React.RefObject<string | null>;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { language } = useLanguage();
	const save = useMutation(
		trpc.conversations.save.mutationOptions({
			onError: () =>
				toast.error(
					localizeUiText(
						language,
						"聊天记录没有保存，请先复制重要内容。",
						"This conversation was not saved. Copy anything important.",
					),
					{ id: "conversation-save-failed" },
				),
		}),
	);
	const written = useRef<string | null>(null);
	const count = useRef(conversation?.messageCount ?? 0);

	const persist = (
		session: ClientSessionState | undefined,
		messageCount: number,
	): void => {
		if (!session) return;
		const sessionId = session.sessionId;
		if (!sessionId) return;
		const token = session.inbox ?? null;
		const streamIndex = session.streamIndex ?? 0;
		count.current = messageCount;
		const cursor = `${sessionId}:${token ?? ""}:${messageCount}`;
		if (written.current === cursor) return;
		written.current = cursor;

		const isNew =
			conversation === null || conversation.sessionId !== session.sessionId;
		save.mutate(
			{
				...record,
				sessionId,
				continuationToken: token,
				streamIndex,
				messageCount,
				...(isNew ? { title: opening.current ?? undefined } : {}),
			},
			{
				onSuccess: () => {
					if (!isNew) return;
					void queryClient.invalidateQueries({
						queryKey: trpc.conversations.list.pathKey(),
					});
				},
			},
		);
	};

	return {
		onSessionChange: (session: ClientSessionState | undefined) => {
			persist(session, count.current);
		},
		onFinish: (snapshot: {
			session?: ClientSessionState;
			messages: readonly unknown[];
		}) => {
			persist(snapshot.session, snapshot.messages.length);
		},
	};
}
