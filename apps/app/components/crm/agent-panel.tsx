"use client";

import { Spinner } from "@crm/ui/components/spinner";
import { cn } from "@crm/ui/lib/utils";
import { useRef, useState } from "react";
import {
	ConversationPicker,
	useConversations,
} from "@/components/crm/agent-conversations";
import { AgentThreadWithHistory } from "@/components/crm/agent-thread";
import {
	type AgentRecord,
	recordCopy,
	recordFilter,
	recordHeader,
} from "@/lib/agent-record";
import { NEW_THREAD, resolveThread } from "@/lib/agent-transcript";
import { useLanguage } from "@/lib/i18n";
import { useRecordSheetView } from "./record-sheet/record-stack";

export function AgentPanel({
	record,
	fullPage = false,
}: {
	record: AgentRecord;
	fullPage?: boolean;
}) {
	const { language } = useLanguage();
	const conversations = useConversations(recordFilter(record));
	const { thread, setThread } = useRecordSheetView("overview");
	const history = conversations.data ?? [];
	const landedOn = useRef<string | null>(null);
	const [newThreadNumber, setNewThreadNumber] = useState(0);
	const startNew = () => {
		setNewThreadNumber((number) => number + 1);
		setThread(NEW_THREAD);
	};

	if (landedOn.current === null && conversations.isSuccess) {
		landedOn.current = history[0]?.id ?? NEW_THREAD;
	}

	const { openId, current } = resolveThread({
		conversations: history,
		fromUrl: thread,
		landedOn: landedOn.current,
	});

	if (conversations.isPending) {
		return (
			<div className="flex flex-1 items-center justify-center">
				<Spinner />
			</div>
		);
	}

	return (
		<div
			className={cn(
				"flex min-h-0 flex-1 flex-col",
				fullPage &&
					"h-[max(18rem,calc(100dvh-19rem))] flex-none [&_[data-slot=message-scroller-viewport]]:overscroll-y-auto",
			)}
		>
			<ConversationPicker
				conversations={history}
				current={current}
				onSelect={(conversation) => setThread(conversation.id)}
				onNew={startNew}
				busy={false}
			/>

			<AgentThreadWithHistory
				key={`${openId ?? NEW_THREAD}:${newThreadNumber}`}
				conversation={current}
				headers={recordHeader(record)}
				record={recordFilter(record)}
				copy={recordCopy(record.kind, language)}
				onNewThread={startNew}
			/>
		</div>
	);
}
