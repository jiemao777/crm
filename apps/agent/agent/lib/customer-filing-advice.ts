import { type Db, db, Prisma } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";

export type FilingAdviceInput = {
	threadId: string;
	sourceMessageId: string;
	email: string;
	personName?: string | null;
	companyName: string;
	domain?: string | null;
	trustLevel: "HIGH" | "MEDIUM" | "LOW";
	evidence: string;
};

export async function proposeCustomerFiling(
	input: FilingAdviceInput,
	userId: string,
	client: Db = db,
) {
	return client.$transaction(
		async (tx) => {
			const member = await tx.member.findUnique({
				where: {
					organizationId_userId: { organizationId: WORKSPACE_ID, userId },
				},
				select: { user: { select: { disabledAt: true } } },
			});
			if (!member || member.user.disabledAt)
				return { proposed: false, reason: "Mailbox owner is unavailable" };
			const email = input.email.trim().toLowerCase();
			const message = await tx.emailMessage.findFirst({
				where: {
					id: input.sourceMessageId,
					threadId: input.threadId,
					AND: [ownMailMessages(userId)],
					thread: { companyId: null, contactId: null },
				},
				select: {
					id: true,
					fromEmail: true,
					recipients: true,
					body: true,
					subject: true,
					sentAt: true,
				},
			});
			const recipients =
				message && Array.isArray(message.recipients)
					? message.recipients.flatMap((value) =>
							value &&
							typeof value === "object" &&
							!Array.isArray(value) &&
							typeof value.email === "string"
								? [value.email]
								: [],
						)
					: [];
			if (
				!message ||
				![message.fromEmail, ...recipients].some(
					(value) => value.toLowerCase() === email,
				)
			)
				return {
					proposed: false,
					reason: "Selected correspondence does not prove that address",
				};
			const transcript =
				`${message.subject ?? ""}\n${message.body ?? ""}`.toLowerCase();
			if (!transcript.includes(input.companyName.trim().toLowerCase()))
				return {
					proposed: false,
					reason: "The source message does not state that company name",
				};
			if (
				(await tx.user.findFirst({
					where: { email: { equals: email, mode: "insensitive" } },
					select: { id: true },
				})) ||
				(await tx.mailboxAccount.findFirst({
					where: { email: { equals: email, mode: "insensitive" } },
					select: { id: true },
				}))
			)
				return {
					proposed: false,
					reason: "Workspace mailbox addresses are not customer suggestions",
				};
			const existing = await tx.customerFilingAdvice.findUnique({
				where: {
					userId_threadId_email: { userId, threadId: input.threadId, email },
				},
			});
			if (existing && existing.status !== "PENDING")
				return {
					proposed: false,
					reason: "This suggestion was already reviewed",
				};
			const data = {
				sourceMessageId: message.id,
				personName: input.personName ?? null,
				companyName: input.companyName,
				domain: input.domain ?? null,
				trustLevel: input.trustLevel,
				trustRank: { LOW: 1, MEDIUM: 2, HIGH: 3 }[input.trustLevel],
				evidence: input.evidence,
				lastContactAt: message.sentAt,
			};
			const advice = await tx.customerFilingAdvice.upsert({
				where: {
					userId_threadId_email: { userId, threadId: input.threadId, email },
				},
				create: { userId, threadId: input.threadId, email, ...data },
				update: data,
			});
			return { proposed: true, adviceId: advice.id };
		},
		{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
	);
}
