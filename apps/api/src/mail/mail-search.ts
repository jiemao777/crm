import type { Prisma } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import { mailPartyPhrase } from "./mail-address-terms";
import {
	mailCopyDirectionWhere,
	mailCopySentFolderWhere,
} from "./mail-copy-direction";

export type MailSearch = {
	address?: string;
	from?: string;
	to?: string;
	addressMatch?: "ALL" | "ANY";
	labelIds?: string[];
	labelMatch?: "ALL" | "ANY";
	after?: string;
	before?: string;
	hasAttachment?: boolean;
	attachmentFilter?: "all" | "has" | "none";
	attachment?: string;
};

export type MailFolderContext = {
	mailboxes?: {
		id: string;
		ownerId?: string;
		legacy?: MailFolderContext["legacyMailbox"];
	}[];
	mailboxAccountId?: string;
	legacyMailbox?: { userId: string; email: string; provider: string };
	access?: {
		account: Prisma.MailboxAccountWhereInput;
		zohoMailbox: Prisma.ZohoMailboxWhereInput;
		copy?: Prisma.EmailMessageSyncWhereInput;
	};
};

export function mailFolderMailboxWhere(
	context: MailFolderContext,
): Prisma.ZohoMailboxWhereInput {
	if (!context.mailboxAccountId) return context.access?.zohoMailbox ?? {};
	return {
		OR: [
			{ account: { id: context.mailboxAccountId } },
			...(context.legacyMailbox?.provider === "ZOHO"
				? [{ userId: context.legacyMailbox.userId, account: null }]
				: []),
		],
	};
}

export function mailSearchWhere(
	input: MailSearch,
	userId?: string,
	ownerIds?: string[],
): Prisma.EmailMessageWhereInput[] {
	const filters: Prisma.EmailMessageWhereInput[] = [];
	const addressFilters: Prisma.EmailMessageWhereInput[] = [];
	const party = (
		value: string | null | undefined,
		fields: ("fromSearch" | "recipientSearch")[],
	): Prisma.EmailMessageWhereInput | undefined => {
		const phrase = mailPartyPhrase(value);
		if (phrase === undefined) return undefined;
		if (phrase === null) return { id: { in: [] } };
		return {
			OR: fields.map((field) =>
				field === "fromSearch"
					? { fromSearch: { contains: phrase } }
					: { recipientSearch: { contains: phrase } },
			),
		};
	};
	const address = party(input.address, ["fromSearch", "recipientSearch"]);
	if (address) filters.push(address);
	const sender = party(input.from, ["fromSearch"]);
	if (sender) addressFilters.push(sender);
	const recipient = party(input.to, ["recipientSearch"]);
	if (recipient) addressFilters.push(recipient);
	if (input.addressMatch === "ANY" && addressFilters.length > 1)
		filters.push({ OR: addressFilters });
	else filters.push(...addressFilters);
	const labelIds = [...new Set(input.labelIds ?? [])];
	if (labelIds.length) {
		const labels: Prisma.EmailMessageWhereInput[] = labelIds.map((labelId) =>
			ownerIds
				? {
						OR: ownerIds.map((ownerId) => ({
							AND: [
								ownMailMessages(ownerId),
								{
									personalLabels: {
										some: {
											userId: ownerId,
											labelId,
											label: { userId: ownerId },
										},
									},
								},
							],
						})),
					}
				: { personalLabels: { some: { userId, labelId, label: { userId } } } },
		);
		filters.push(
			!userId
				? { id: { in: [] } }
				: input.labelMatch === "ANY"
					? { OR: labels }
					: { AND: labels },
		);
	}
	if (input.after)
		filters.push({
			sentAt: {
				gte: new Date(
					input.after.length === 10
						? `${input.after}T00:00:00.000Z`
						: input.after,
				),
			},
		});
	if (input.before)
		filters.push({
			sentAt: {
				lt:
					input.before.length === 10
						? new Date(
								new Date(`${input.before}T00:00:00.000Z`).getTime() + 86400000,
							)
						: new Date(input.before),
			},
		});
	const attachmentFilter =
		input.attachmentFilter ?? (input.hasAttachment ? "has" : "all");
	if (attachmentFilter === "has") filters.push({ attachments: { some: {} } });
	else if (attachmentFilter === "none")
		filters.push({ attachments: { none: {} } });
	if (input.attachment?.trim())
		filters.push({
			attachments: {
				some: {
					filename: { contains: input.attachment.trim(), mode: "insensitive" },
				},
			},
		});
	return filters;
}

const discardedProviderPaths = [
	"SPAM",
	"JUNK",
	"JUNK EMAIL",
	"JUNK E-MAIL",
	"垃圾邮件",
	"垃圾郵件",
	"TRASH",
	"DELETED ITEMS",
	"已删除邮件",
	"已刪除郵件",
];

export function isDiscardedProviderFolder(path: string) {
	return discardedProviderPaths.includes(path.toUpperCase());
}

export function discardedProviderMailWhere(
	context: MailFolderContext,
): Prisma.EmailMessageWhereInput {
	const path = { in: discardedProviderPaths, mode: "insensitive" as const };
	const legacyFolder = { mailbox: mailFolderMailboxWhere(context), path };
	return {
		OR: [
			{ zohoMailboxFolder: legacyFolder },
			{ folderCopies: { some: { folder: legacyFolder } } },
			{
				syncs: {
					some: {
						AND: [
							context.access?.copy ?? {},
							{
								providerDeletedAt: null,
								mailboxAccountId: context.mailboxAccountId,
								folder: { path },
							},
						],
					},
				},
			},
		],
	};
}

export function mailFolderWhere(
	folder: string,
	context: MailFolderContext = {},
): Prisma.EmailMessageWhereInput {
	const matching = matchingMailFolder(folder, context);
	return folder === "inbox"
		? { AND: [matching, { NOT: discardedProviderMailWhere(context) }] }
		: matching;
}

function matchingMailFolder(
	folder: string,
	context: MailFolderContext,
): Prisma.EmailMessageWhereInput {
	if (context.mailboxAccountId) {
		const mailboxAccountId = context.mailboxAccountId;
		const definition =
			folder === "inbox"
				? { kind: "INBOX" as const }
				: folder === "sent"
					? { kind: "SENT" as const }
					: { path: folder };
		const copies: Prisma.EmailMessageWhereInput[] = [
			{
				syncs: {
					some: {
						providerDeletedAt: null,
						mailboxAccountId,
						folder: { mailboxAccountId, ...definition },
					},
				},
			},
		];
		if (folder === "inbox")
			copies.push({
				syncs: {
					some: { providerDeletedAt: null, mailboxAccountId, inbox: true },
				},
			});
		if (folder.startsWith("label:"))
			copies.push({
				syncs: {
					some: {
						providerDeletedAt: null,
						mailboxAccountId,
						labels: { some: { folder: { mailboxAccountId, path: folder } } },
					},
				},
			});
		if (folder === "sent")
			copies.push({
				syncs: {
					some: {
						providerDeletedAt: null,
						mailboxAccountId,
						source: `crm-smtp:${mailboxAccountId}`,
					},
				},
			});
		if (folder === "sent")
			copies.push({
				syncs: {
					some: {
						providerDeletedAt: null,
						mailboxAccountId,
						direction: "OUTBOUND",
						OR: [{ providerSent: null }, { providerSent: true }],
					},
				},
			});
		const legacy = context.legacyMailbox;
		const mailbox = mailFolderMailboxWhere(context);
		copies.push(
			{ zohoMailboxFolder: { mailbox, ...definition } },
			{ folderCopies: { some: { folder: { mailbox, ...definition } } } },
		);
		if (legacy && (folder === "inbox" || folder === "sent")) {
			const identity: Prisma.EmailMessageSyncWhereInput = {
				providerDeletedAt: null,
				userId: legacy.userId,
				mailboxAccountId: null,
				OR: [
					{ mailboxAddress: legacy.email },
					{
						mailboxAddress: null,
						source: legacy.provider === "GMAIL" ? "gmail" : "zoho",
					},
				],
			};
			copies.push({
				syncs: {
					some:
						folder === "inbox"
							? { ...identity, inbox: true }
							: {
									userId: legacy.userId,
									mailboxAccountId: null,
									source: "crm-smtp",
									OR: [
										{ mailboxAddress: legacy.email },
										{
											mailboxAddress: null,
											message: { fromEmail: legacy.email },
										},
									],
								},
				},
			});
		}
		return { OR: copies };
	}
	const mailbox = context.access ? { mailbox: context.access.zohoMailbox } : {};
	const accountFolder = context.access
		? { mailboxAccount: { is: context.access.account } }
		: {};
	const accountSync = context.access
		? {
				AND: [
					{ providerDeletedAt: null },
					context.access.copy ?? {},
					{ mailboxAccount: { is: context.access.account } },
				],
			}
		: {};
	if (folder === "inbox")
		return {
			OR: [
				mailCopyDirectionWhere("INBOUND", context.access?.copy ?? {}),
				{
					syncs: {
						some: {
							providerDeletedAt: null,
							AND: [context.access?.copy ?? {}, { inbox: true }],
						},
					},
				},
				{ zohoMailboxFolder: { ...mailbox, kind: "INBOX" } },
				{ folderCopies: { some: { folder: { ...mailbox, kind: "INBOX" } } } },
				{
					syncs: {
						some: {
							providerDeletedAt: null,
							...accountSync,
							folder: { ...accountFolder, kind: "INBOX" },
						},
					},
				},
			],
		};
	if (folder === "sent")
		return {
			OR: [
				mailCopySentFolderWhere(context.access?.copy ?? {}),
				{ folderCopies: { some: { folder: { ...mailbox, kind: "SENT" } } } },
				{
					syncs: {
						some: {
							providerDeletedAt: null,
							...accountSync,
							folder: { ...accountFolder, kind: "SENT" },
						},
					},
				},
			],
		};
	return {
		OR: [
			{ zohoMailboxFolder: { ...mailbox, path: folder } },
			{ folderCopies: { some: { folder: { ...mailbox, path: folder } } } },
			{
				syncs: {
					some: {
						providerDeletedAt: null,
						...accountSync,
						folder: { ...accountFolder, path: folder },
					},
				},
			},
			...(folder.startsWith("label:")
				? [
						{
							syncs: {
								some: {
									providerDeletedAt: null,
									...accountSync,
									labels: {
										some: { folder: { ...accountFolder, path: folder } },
									},
								},
							},
						},
					]
				: []),
		],
	};
}
