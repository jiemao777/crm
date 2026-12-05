import { defineTool } from "eve/tools";
import { z } from "zod";
import { isAutomated } from "../lib/approval";
import { proposeCustomerFiling } from "../lib/customer-filing-advice";

export default defineTool({
	description:
		"Propose a customer filing suggestion from a proven address in this task's unlinked mail thread. Record actual company/person evidence and explicit confidence; never invent company facts or file a customer automatically.",
	inputSchema: z.object({
		threadId: z.string().min(1),
		sourceMessageId: z.string().min(1),
		email: z.string().email(),
		personName: z.string().trim().max(200).nullable().optional(),
		companyName: z.string().trim().min(1).max(200),
		domain: z.string().trim().max(253).nullable().optional(),
		trustLevel: z.enum(["HIGH", "MEDIUM", "LOW"]),
		evidence: z.string().trim().min(1).max(2000),
	}),
	approval: ({ session, toolInput }) =>
		isAutomated(session) &&
		session.auth.current?.attributes.taskKind === "mail-intake" &&
		session.auth.current.attributes.emailThreadId === toolInput?.threadId
			? "not-applicable"
			: "user-approval",
	async execute(input, ctx) {
		const auth = ctx.session.auth.current;
		const automated = isAutomated(ctx.session);
		const userId = automated ? auth?.attributes.userId : auth?.principalId;
		if (
			typeof userId !== "string" ||
			(automated &&
				(auth?.attributes.taskKind !== "mail-intake" ||
					auth.attributes.emailThreadId !== input.threadId))
		)
			return { proposed: false, reason: "No authorized mailbox task" };
		return proposeCustomerFiling(input, userId);
	},
});
