import type { Db, MailboxAccountModel, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";

export function accountCanSend(account: {
	enabled: boolean;
	provider: string;
	smtpHost: string | null;
	encryptedPassword: string | null;
}) {
	return (
		account.enabled &&
		account.provider !== "GMAIL" &&
		!!account.smtpHost &&
		!!account.encryptedPassword
	);
}

export function assertMailboxAccount(
	database: Db | Prisma.TransactionClient,
	actorId: string,
	accountId: string,
	action: "send",
): Promise<
	MailboxAccountModel & { smtpHost: string; encryptedPassword: string }
>;
export function assertMailboxAccount(
	database: Db | Prisma.TransactionClient,
	actorId: string,
	accountId: string,
	action: "read" | "send" | "download",
): Promise<MailboxAccountModel>;
export async function assertMailboxAccount(
	database: Db | Prisma.TransactionClient,
	actorId: string,
	accountId: string,
	action: "read" | "send" | "download",
) {
	const access = new AccessService(database as Db);
	await access.assert(actorId, "mail", action);
	const account = await database.mailboxAccount.findUnique({
		where: { id: accountId },
	});
	if (!account) throw new NotFoundException("Mailbox account not found.");
	await requireWorkspaceRole(database as Db, account.userId);
	if (action === "send" && !accountCanSend(account))
		throw new ForbiddenException("This mailbox account cannot send mail.");
	if (account.userId === actorId) return account;
	const grant = await database.mailboxAccountGrant.findUnique({
		where: {
			mailboxAccountId_recipientId: {
				mailboxAccountId: accountId,
				recipientId: actorId,
			},
		},
	});
	if (grant) {
		if (
			action === "read"
				? grant.canRead
				: action === "send"
					? grant.canSend
					: grant.canRead && grant.canDownload
		)
			return account;
		throw new ForbiddenException(
			"This mailbox account has not authorized this operation.",
		);
	}
	if (account.legacyDefault) {
		await access.assertMailbox(actorId, account.userId, action);
		return account;
	}
	throw new ForbiddenException(
		"This mailbox account has not authorized this operation.",
	);
}

export async function resolveMailboxAlias(
	database: Db | Prisma.TransactionClient,
	account: { id: string; email: string },
	aliasId?: string | null,
) {
	if (!aliasId)
		return {
			email: account.email,
			displayName: null,
			aliasId: null,
			aliasVersion: null,
		};
	const alias = await database.mailboxAlias.findFirst({
		where: {
			id: aliasId,
			mailboxAccountId: account.id,
			verifiedAt: { not: null },
		},
	});
	if (!alias)
		throw new ForbiddenException(
			"The selected sending alias is not verified for this mailbox account.",
		);
	return {
		email: alias.email,
		displayName: alias.displayName || null,
		aliasId: alias.id,
		aliasVersion: alias.version,
	};
}

export async function accountCapabilities(
	database: Db,
	actorId: string,
	account: Prisma.MailboxAccountGetPayload<object>,
) {
	const effective = await new AccessService(database).effective(actorId);
	const allowed = (action: "read" | "send" | "download") =>
		!effective.enabled ||
		grantScopes(effective.grants, "mail", action).length > 0;
	const own = account.userId === actorId;
	const grant = own
		? null
		: await database.mailboxAccountGrant.findUnique({
				where: {
					mailboxAccountId_recipientId: {
						mailboxAccountId: account.id,
						recipientId: actorId,
					},
				},
			});
	const legacy =
		!own && account.legacyDefault && !effective.enabled
			? await database.mailboxShare.findUnique({
					where: {
						ownerId_recipientId: {
							ownerId: account.userId,
							recipientId: actorId,
						},
					},
				})
			: null;
	const old =
		!own && account.legacyDefault && effective.enabled
			? await database.accessMailboxGrant.findUnique({
					where: {
						ownerId_recipientId: {
							ownerId: account.userId,
							recipientId: actorId,
						},
					},
				})
			: null;
	const legacySendingAllowed =
		own ||
		!!grant ||
		!old?.canSend ||
		!(await database.zohoMailbox.count({
			where: { userId: account.userId, account: { legacyDefault: false } },
		}));
	return {
		canRead:
			allowed("read") &&
			(own || (grant ? grant.canRead : !!legacy || !!old?.canRead)),
		canSend:
			allowed("send") &&
			accountCanSend(account) &&
			(own || (grant ? grant.canSend : !!old?.canSend && legacySendingAllowed)),
		canDownload:
			allowed("download") &&
			(own ||
				(grant
					? grant.canRead && grant.canDownload
					: !!legacy || !!(old?.canRead && old.canDownload))),
	};
}
