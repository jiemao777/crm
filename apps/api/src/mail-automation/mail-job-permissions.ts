import { createHash } from "node:crypto";
import type { Db, Prisma } from "@crm/db";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import {
	assertMailboxAccount,
	resolveMailboxAlias,
} from "../mail-accounts/mail-account-access";

export async function mailJobPermissions(
	db: Db | Prisma.TransactionClient,
	userId: string,
	draft: {
		senderOwnerId?: string | null;
		senderAccountId?: string | null;
		senderAliasId?: string | null;
	},
) {
	const access = new AccessService(db as Db);
	const effective = await access.assert(userId, "mail", "send");
	let ownerId = draft.senderOwnerId ?? userId;
	let sender: string;
	let accountVersion: number | null = null;
	let accountGrantVersion: number | null = null;
	let aliasVersion: number | null = null;
	if (draft.senderAccountId) {
		const account = await assertMailboxAccount(
			db,
			userId,
			draft.senderAccountId,
			"send",
		);
		ownerId = account.userId;
		accountVersion = account.version;
		const alias = await resolveMailboxAlias(db, account, draft.senderAliasId);
		sender = alias.email;
		if (draft.senderAliasId) {
			const row = await db.mailboxAlias.findUnique({
				where: { id: draft.senderAliasId },
				select: { version: true },
			});
			aliasVersion = row?.version ?? null;
		}
		if (ownerId !== userId) {
			const grant = await db.mailboxAccountGrant.findUnique({
				where: {
					mailboxAccountId_recipientId: {
						mailboxAccountId: account.id,
						recipientId: userId,
					},
				},
				select: { version: true },
			});
			accountGrantVersion = grant?.version ?? null;
		}
	} else {
		await access.assertMailbox(userId, ownerId, "send");
		const mailbox = await db.zohoMailbox.findUnique({
			where: { userId: ownerId },
			select: { email: true },
		});
		if (!mailbox)
			throw new ForbiddenException("No sending mailbox is connected.");
		sender = mailbox.email;
	}
	const legacyGrant =
		ownerId !== userId
			? await db.accessMailboxGrant.findUnique({
					where: { ownerId_recipientId: { ownerId, recipientId: userId } },
					select: { version: true },
				})
			: null;
	const permissions = {
		policyVersion: effective.policyVersion,
		memberVersion: effective.memberVersion,
		grants: createHash("sha256")
			.update(
				JSON.stringify(
					effective.grants
						.map((grant) => `${grant.resource}:${grant.action}:${grant.scope}`)
						.sort(),
				),
			)
			.digest("hex"),
		ownerId,
		accountId: draft.senderAccountId ?? null,
		accountVersion,
		accountGrantVersion,
		legacyGrantVersion: legacyGrant?.version ?? null,
		aliasId: draft.senderAliasId ?? null,
		aliasVersion,
	};
	return { sender, permissions };
}
