import type { Db, Prisma } from "./index";
import { WORKSPACE_ID } from "./workspace";

export function ownMailMessages(
	userId: string | null | undefined,
): Prisma.EmailMessageWhereInput {
	if (!userId) return { id: { in: [] } };
	return {
		OR: [
			{ syncedByUserId: userId, syncs: { none: { userId } } },
			{ syncs: { some: { userId, providerDeletedAt: null } } },
		],
	};
}

export function readableMailMessages(
	userId: string | null | undefined,
): Prisma.EmailMessageWhereInput {
	if (!userId) return { id: { in: [] } };
	return { OR: Object.values(mailMessageReadScopes(userId)) };
}

export function mailMessageReadScopes(userId: string) {
	return {
		mailbox_owner: ownMailMessages(userId),
		record_shared: {
			thread: {
				company: {
					is: {
						poolState: "PRIVATE",
						resourceShares: {
							some: {
								kind: "MAIL",
								recipientId: userId,
								recipient: {
									disabledAt: null,
									members: { some: { organizationId: WORKSPACE_ID } },
								},
							},
						},
					},
				},
			},
		},
		legacy_mailbox_grant: {
			syncs: {
				some: {
					providerDeletedAt: null,
					source: { not: "crm-distribution" },
					OR: [
						{ mailboxAccountId: null },
						{
							mailboxAccount: {
								legacyDefault: true,
								grants: { none: { recipientId: userId } },
							},
						},
					],
					user: {
						disabledAt: null,
						members: { some: { organizationId: WORKSPACE_ID } },
						mailboxSharesGiven: { some: { recipientId: userId } },
					},
				},
			},
		},
		mailbox_grant: {
			syncs: {
				some: {
					providerDeletedAt: null,
					source: { not: "crm-distribution" },
					mailboxAccount: {
						user: {
							disabledAt: null,
							members: { some: { organizationId: WORKSPACE_ID } },
						},
						grants: { some: { recipientId: userId, canRead: true } },
					},
				},
			},
		},
	} satisfies Record<string, Prisma.EmailMessageWhereInput>;
}

export function mailboxAccountMessages(
	userId: string,
	accountId: string,
	legacyMailbox?: { email: string; provider: string },
): Prisma.EmailMessageWhereInput {
	return {
		AND: [
			ownMailMessages(userId),
			mailboxAccountCopies(
				accountId,
				legacyMailbox ? { ...legacyMailbox, userId } : undefined,
			),
		],
	};
}

export function mailboxAccountCopies(
	accountId: string,
	legacyMailbox?: { userId: string; email: string; provider: string },
): Prisma.EmailMessageWhereInput {
	const copies: Prisma.EmailMessageWhereInput[] = [
		{
			syncs: { some: { mailboxAccountId: accountId, providerDeletedAt: null } },
		},
	];
	if (legacyMailbox)
		copies.push(
			{
				syncs: {
					some: {
						providerDeletedAt: null,
						userId: legacyMailbox.userId,
						mailboxAccountId: null,
						OR: [
							{ mailboxAddress: legacyMailbox.email },
							{
								mailboxAddress: null,
								source: legacyMailbox.provider === "GMAIL" ? "gmail" : "zoho",
							},
							{
								mailboxAddress: null,
								source: "crm-smtp",
								message: { fromEmail: legacyMailbox.email },
							},
						],
					},
				},
			},
			{
				syncedByUserId: legacyMailbox.userId,
				syncs: { none: {} },
				OR: [
					{ fromEmail: legacyMailbox.email },
					...(legacyMailbox.provider === "ZOHO"
						? [
								{
									zohoMailboxFolder: {
										mailbox: { userId: legacyMailbox.userId },
									},
								},
							]
						: []),
				],
			},
		);
	return { OR: copies };
}

export function legacyMailboxMessages(
	userId: string,
): Prisma.EmailMessageWhereInput {
	return {
		AND: [
			ownMailMessages(userId),
			{
				OR: [
					{ syncs: { none: {} } },
					{
						syncs: {
							some: {
								providerDeletedAt: null,
								userId,
								source: { not: "crm-distribution" },
								OR: [
									{ mailboxAccountId: null },
									{ mailboxAccount: { legacyDefault: true } },
								],
							},
						},
					},
				],
			},
		],
	};
}

export function downloadableMailMessages(
	userId: string,
	legacyOwnerIds: string[],
): Prisma.EmailMessageWhereInput {
	return {
		OR: [
			ownMailMessages(userId),
			{
				syncs: {
					some: {
						providerDeletedAt: null,
						source: { not: "crm-distribution" },
						mailboxAccount: {
							user: {
								disabledAt: null,
								members: { some: { organizationId: WORKSPACE_ID } },
							},
							grants: {
								some: { recipientId: userId, canRead: true, canDownload: true },
							},
						},
					},
				},
			},
			{
				syncs: {
					some: {
						providerDeletedAt: null,
						source: { not: "crm-distribution" },
						userId: { in: legacyOwnerIds },
						user: {
							disabledAt: null,
							members: { some: { organizationId: WORKSPACE_ID } },
						},
						OR: [
							{ mailboxAccountId: null },
							{
								mailboxAccount: {
									legacyDefault: true,
									grants: { none: { recipientId: userId } },
								},
							},
						],
					},
				},
			},
		],
	};
}

export function readableMailThreads(
	userId: string | null | undefined,
): Prisma.EmailThreadWhereInput {
	return { messages: { some: readableMailMessages(userId) } };
}

export async function readMailHistory(
	db: Db,
	anchor: Prisma.EmailThreadWhereInput,
	userId: string | null | undefined,
	limit = 5,
	messagesPerThread = 6,
) {
	const scope = readableMailMessages(userId);
	const groups = await db.emailMessage.groupBy({
		by: ["threadId"],
		where: { AND: [scope], thread: anchor },
		_count: { _all: true },
		_max: { sentAt: true },
		orderBy: [{ _max: { sentAt: "desc" } }, { threadId: "desc" }],
		take: Math.min(Math.max(limit, 1), 20),
	});
	const rows = await db.emailThread.findMany({
		where: {
			id: { in: groups.map((group) => group.threadId) },
			...readableMailThreads(userId),
		},
		select: {
			id: true,
			contact: { select: { id: true, firstName: true, lastName: true } },
			messages: {
				where: scope,
				orderBy: [{ sentAt: "desc" }, { id: "desc" }],
				take: Math.min(Math.max(messagesPerThread, 1), 20),
				select: {
					direction: true,
					fromEmail: true,
					fromName: true,
					sentAt: true,
					body: true,
					snippet: true,
					subject: true,
				},
			},
		},
	});
	const byId = new Map(rows.map((row) => [row.id, row]));
	return groups.flatMap((group) => {
		const row = byId.get(group.threadId);
		const latest = row?.messages[0];
		return row && latest
			? [
					{
						...row,
						subject: latest.subject,
						messageCount: group._count._all,
						lastMessageAt: latest.sentAt,
					},
				]
			: [];
	});
}

export function readableMailActivities(
	userId: string | null | undefined,
): Prisma.ActivityWhereInput {
	return mailActivityScope(readableMailMessages(userId));
}

export function mailActivityScope(
	scope: Prisma.EmailMessageWhereInput,
): Prisma.ActivityWhereInput {
	const hidden = { messages: { some: { NOT: scope } } };
	return {
		AND: [
			{
				OR: [
					{ emailThreadId: null },
					{ emailThread: { messages: { some: scope } } },
				],
			},
			{
				OR: [
					{ type: { not: "ENRICHMENT" } },
					{
						AND: [
							{
								OR: [
									{ contactId: null },
									{ contact: { emailThreads: { none: hidden } } },
								],
							},
							{
								OR: [
									{ companyId: null },
									{ company: { emailThreads: { none: hidden } } },
								],
							},
						],
					},
				],
			},
		],
	};
}
