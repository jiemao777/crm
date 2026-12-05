import type { EmailDirection, Prisma } from "@crm/db";
import type { MailFolderContext } from "./mail-search";

export function mailCopyWhere(
	context: MailFolderContext,
	userId?: string,
	scope?: "mine" | "shared",
): Prisma.EmailMessageSyncWhereInput {
	const conditions: Prisma.EmailMessageSyncWhereInput[] = [
		{ providerDeletedAt: null },
		context.access?.copy ?? (userId ? { userId } : { id: { in: [] } }),
	];
	if (scope)
		conditions.push(
			scope === "mine" ? { userId } : { userId: { not: userId } },
		);
	if (context.mailboxAccountId) {
		const identities: Prisma.EmailMessageSyncWhereInput[] = [
			{ mailboxAccountId: context.mailboxAccountId },
		];
		const legacy = context.legacyMailbox;
		if (legacy)
			identities.push({
				userId: legacy.userId,
				mailboxAccountId: null,
				OR: [
					{ mailboxAddress: { equals: legacy.email, mode: "insensitive" } },
					{
						mailboxAddress: null,
						source: legacy.provider === "GMAIL" ? "gmail" : "zoho",
					},
					{
						mailboxAddress: null,
						source: "crm-smtp",
						message: {
							fromEmail: { equals: legacy.email, mode: "insensitive" },
						},
					},
				],
			});
		conditions.push({ OR: identities });
	}
	return { AND: conditions };
}

export function mailViewContext(
	context: MailFolderContext,
	userId?: string,
	scope: "mine" | "shared" = "mine",
): MailFolderContext {
	if (!context.access) return context;
	const owner = scope === "mine" ? { userId } : { userId: { not: userId } };
	return {
		...context,
		access: {
			account: { AND: [context.access.account, owner] },
			zohoMailbox: { AND: [context.access.zohoMailbox, owner] },
			copy: mailCopyWhere(context, userId, scope),
		},
	};
}

export function mailCopyDirectionWhere(
	direction: EmailDirection,
	copy: Prisma.EmailMessageSyncWhereInput,
): Prisma.EmailMessageWhereInput {
	copy = { AND: [copy, { providerDeletedAt: null }] };
	return {
		OR: [
			{ syncs: { some: { AND: [copy, { direction }] } } },
			{
				AND: [
					{ direction },
					{ syncs: { none: { AND: [copy, { direction: { not: null } }] } } },
				],
			},
		],
	};
}

export function mailCopySentFolderWhere(
	copy: Prisma.EmailMessageSyncWhereInput,
): Prisma.EmailMessageWhereInput {
	copy = { AND: [copy, { providerDeletedAt: null }] };
	return {
		OR: [
			{ syncs: { some: { AND: [copy, { providerSent: true }] } } },
			{
				syncs: {
					some: { AND: [copy, { direction: "OUTBOUND", providerSent: null }] },
				},
			},
			{
				AND: [
					{ direction: "OUTBOUND" },
					{
						syncs: {
							none: {
								AND: [
									copy,
									{
										OR: [
											{ direction: { not: null } },
											{ providerSent: { not: null } },
										],
									},
								],
							},
						},
					},
				],
			},
		],
	};
}

export function mailCopyProjection<
	T extends {
		direction: EmailDirection;
		syncs: { direction: EmailDirection | null; userId: string }[];
	},
>(message: T, userId?: string, folder?: string) {
	const { syncs, ...visible } = message;
	const own = syncs.filter((copy) => copy.userId === userId);
	const copies = own.length ? own : syncs;
	const preferred =
		folder === "sent" ? "OUTBOUND" : folder === "inbox" ? "INBOUND" : undefined;
	const direction =
		copies.find((copy) => copy.direction === preferred)?.direction ??
		copies.find((copy) => copy.direction !== null)?.direction ??
		message.direction;
	return { ...visible, direction };
}
