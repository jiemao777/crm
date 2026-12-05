import type { Db, Prisma } from "@crm/db";
import {
	legacyMailboxMessages,
	mailboxAccountMessages,
	ownMailMessages,
} from "@crm/db/mail-access";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import { normaliseMessageId } from "./mime";

export const MAIL_DRAFT_SOURCE_SELECT = {
	senderOwnerId: true,
	senderAccountId: true,
	originMessageId: true,
	threadId: true,
	inReplyTo: true,
	references: true,
} as const;

export type MailDraftSourceFields = {
	senderOwnerId?: string | null;
	senderAccountId?: string | null;
	originMessageId?: string | null;
	threadId?: string | null;
	inReplyTo?: string | null;
	references?: string | null;
	composeMode?: string;
};

export function readMailDraftSource(
	value: unknown,
): MailDraftSourceFields | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const row = value as Record<string, unknown>;
	const result: MailDraftSourceFields = {};
	for (const key of Object.keys(
		MAIL_DRAFT_SOURCE_SELECT,
	) as (keyof typeof MAIL_DRAFT_SOURCE_SELECT)[]) {
		const entry = row[key];
		if (entry != null && typeof entry !== "string") return null;
		result[key] = entry ?? null;
	}
	return result;
}

export async function assertMailDraftSourceReadable(
	client: Db | Prisma.TransactionClient,
	userId: string,
	input: MailDraftSourceFields,
	requireMailboxRead = false,
) {
	const access = new AccessService(client as Db);
	await access.assert(userId, "mail", "read");
	if (
		!requireMailboxRead &&
		!input.originMessageId &&
		!input.threadId &&
		!input.inReplyTo &&
		!input.references
	)
		return;
	const account = input.senderAccountId
		? await assertMailboxAccount(client, userId, input.senderAccountId, "read")
		: null;
	const ownerId = account?.userId ?? input.senderOwnerId ?? userId;
	if (!account && ownerId !== userId)
		await access.assertMailbox(userId, ownerId, "read");
	if (
		!input.originMessageId &&
		!input.threadId &&
		!input.inReplyTo &&
		!input.references
	)
		return;
	const scope = account
		? {
				OR: [
					mailboxAccountMessages(
						ownerId,
						account.id,
						account.legacyDefault
							? { email: account.email, provider: account.provider }
							: undefined,
					),
					...(ownerId === userId
						? [
								{
									syncs: {
										some: {
											userId,
											source: "crm-distribution",
											providerDeletedAt: null,
										},
									},
								},
							]
						: []),
				],
			}
		: ownerId === userId
			? ownMailMessages(userId)
			: legacyMailboxMessages(ownerId);
	if (
		input.originMessageId &&
		!(await client.emailMessage.count({
			where: { id: input.originMessageId, AND: [scope] },
		}))
	)
		throw new NotFoundException("The original message is not in your mailbox.");
	if (
		input.threadId &&
		!(await client.emailThread.count({
			where: { id: input.threadId, messages: { some: scope } },
		}))
	)
		throw new NotFoundException("This thread is not in your mailbox.");
	const ids = [
		...new Set(
			[input.inReplyTo, ...(input.references?.match(/<[^>]+>/g) ?? [])]
				.filter((value): value is string => !!value)
				.map(normaliseMessageId),
		),
	];
	if (ids.length) {
		const variants = ids.flatMap((id) => [id, `<${id}>`]);
		const messages = await client.emailMessage.findMany({
			where: {
				AND: [
					scope,
					{
						OR: [
							{ rfcMessageId: { in: variants } },
							{ originalRfcMessageId: { in: variants } },
						],
					},
				],
			},
			select: { rfcMessageId: true, originalRfcMessageId: true },
		});
		if (
			ids.some(
				(id) =>
					!messages.some(
						(message) =>
							normaliseMessageId(message.rfcMessageId) === id ||
							(message.originalRfcMessageId != null &&
								normaliseMessageId(message.originalRfcMessageId) === id),
					),
			)
		)
			throw new NotFoundException(
				"The referenced mail is not in your mailbox.",
			);
	}
}

export async function mailDraftSourceReadable(
	client: Db | Prisma.TransactionClient,
	userId: string,
	input: MailDraftSourceFields,
	requireMailboxRead = false,
) {
	try {
		await assertMailDraftSourceReadable(
			client,
			userId,
			input,
			requireMailboxRead,
		);
		return true;
	} catch (error) {
		if (
			error instanceof ForbiddenException ||
			error instanceof NotFoundException
		)
			return false;
		throw error;
	}
}

export function mailDraftSourceReadCache(
	client: Db | Prisma.TransactionClient,
	userId: string,
	requireMailboxRead = false,
) {
	const values = new Map<string, Promise<boolean>>();
	return (input: MailDraftSourceFields) => {
		const key = JSON.stringify(readMailDraftSource(input));
		const existing = values.get(key);
		if (existing) return existing;
		const pending = mailDraftSourceReadable(
			client,
			userId,
			input,
			requireMailboxRead,
		);
		values.set(key, pending);
		return pending;
	};
}
