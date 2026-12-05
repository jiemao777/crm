"use client";

import { useQuery } from "@tanstack/react-query";
import { RecordAgentInsight } from "@/components/crm/record-agent-insight";
import { useTRPC } from "@/lib/trpc/client";

export function MailContactInsight({
	contactId,
	onOpen,
}: {
	contactId: string;
	onOpen: () => void;
}) {
	const trpc = useTRPC();
	const contact = useQuery({
		...trpc.contacts.byId.queryOptions({ id: contactId }),
		staleTime: 30000,
		retry: false,
	});
	return (
		<RecordAgentInsight
			record={{ kind: "contact", id: contactId }}
			brief={contact.data?.brief}
			onOpen={onOpen}
		/>
	);
}
