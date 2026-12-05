import type { Db } from "@crm/db";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { assertMailDraftSourceReadable } from "../google/mail-draft-access";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import { customerFollowTaskAuthorizedScope } from "./customer-follow-task-scope";

export async function customerMailReplyTaskAuthorizedScope(
	db: Db,
	rule: Parameters<typeof customerFollowTaskAuthorizedScope>[1],
	executorId: string,
	source: {
		messageId: string;
		mailboxAccountId: string | null;
		ownerId: string;
	},
) {
	const authorization = await customerFollowTaskAuthorizedScope(
		db,
		rule,
		executorId,
	);
	if (!authorization.allowed) return authorization;
	try {
		for (const actorId of new Set([rule.configuredById, executorId]))
			await assertMailDraftSourceReadable(
				db,
				actorId,
				{
					originMessageId: source.messageId,
					senderAccountId: source.mailboxAccountId,
					senderOwnerId: source.ownerId,
				},
				true,
			);
		const access = new AccessService(db);
		await access.assert(executorId, "mail", "send");
		if (source.mailboxAccountId)
			await assertMailboxAccount(
				db,
				executorId,
				source.mailboxAccountId,
				"send",
			);
		else await access.assertMailbox(executorId, source.ownerId, "send");
	} catch (error) {
		if (
			error instanceof ForbiddenException ||
			error instanceof NotFoundException
		)
			return {
				allowed: false as const,
				reason: "SOURCE_MAIL_OR_REPLY_PERMISSION_UNAVAILABLE",
			};
		throw error;
	}
	return authorization;
}
