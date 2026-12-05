import type { RouterOutputs } from "./trpc/types";

type Thread = RouterOutputs["google"]["thread"];
type Message = Pick<
	Thread["messages"][number],
	"id" | "direction" | "fromEmail" | "recipients"
>;

export function mailReadingHref(
	threadId: string,
	messageId?: string | null,
	companyId?: string | null,
	expanded = false,
) {
	const params = new URLSearchParams({ thread: threadId });
	if (messageId) params.set("message", messageId);
	if (companyId && messageId) {
		params.set("fromCustomer", companyId);
		params.set("customerMessage", messageId);
	}
	if (expanded) params.set("reading", "expanded");
	return `/mail?${params}`;
}

export function mailQuotationCustomer(
	thread:
		| {
				company?: { id: string } | null;
				customerActions?: Thread["customerActions"];
		  }
		| undefined,
	message: Message,
	origin: { fromCustomer: string | null; customerMessage: string | null },
) {
	if (origin.fromCustomer && origin.customerMessage === message.id) {
		if (thread?.company && thread.company.id !== origin.fromCustomer)
			return undefined;
		return origin.fromCustomer;
	}
	if (thread?.company) return thread.company.id;
	const actions = thread?.customerActions?.[message.id];
	if (!actions) return undefined;
	const addresses =
		message.direction === "OUTBOUND"
			? message.recipients
					.filter((recipient) => recipient.kind === "to")
					.map((recipient) => recipient.email)
			: [message.fromEmail];
	let companyId: string | undefined;
	for (const address of addresses) {
		const action = actions[address.trim().toLowerCase()];
		if (action?.kind !== "company" || (companyId && companyId !== action.id))
			return undefined;
		companyId = action.id;
	}
	return companyId;
}
