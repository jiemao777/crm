import type { Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	AccessService,
	type RequestAuthorization,
} from "../access/access.service";
import type { MailFolderContext } from "./mail-search";

export async function readableMailFolderContext(
	db: Db,
	userId: string | undefined,
	context: MailFolderContext = {},
	options: { resolveIds?: boolean; authorization?: RequestAuthorization } = {},
): Promise<MailFolderContext> {
	const denied = {
		account: { id: { in: [] } },
		zohoMailbox: { id: { in: [] } },
		copy: { id: { in: [] } },
	};
	if (
		!userId ||
		(options.authorization && options.authorization.userId !== userId)
	)
		return { ...context, access: denied };
	const effective = await (options.authorization?.effective() ??
		new AccessService(db).effective(userId));
	if (
		effective.enabled &&
		!grantScopes(effective.grants, "mail", "read").length
	)
		return { ...context, access: denied };
	const active: Prisma.UserWhereInput = {
		disabledAt: null,
		members: {
			some: {
				organizationId: WORKSPACE_ID,
				role: { in: ["owner", "admin", "member"] },
			},
		},
	};
	const legacy: Prisma.UserWhereInput = effective.enabled
		? {
				id: {
					in: (
						await db.accessMailboxGrant.findMany({
							where: { recipientId: userId, canRead: true },
							select: { ownerId: true },
						})
					).map((grant) => grant.ownerId),
				},
			}
		: { mailboxSharesGiven: { some: { recipientId: userId } } };
	const account: Prisma.MailboxAccountWhereInput = {
		user: active,
		OR: [
			{ userId },
			{ grants: { some: { recipientId: userId, canRead: true } } },
			{
				legacyDefault: true,
				grants: { none: { recipientId: userId } },
				user: legacy,
			},
		],
	};
	const zohoMailbox: Prisma.ZohoMailboxWhereInput = {
		user: active,
		OR: [
			{ account: { is: account } },
			{ account: null, user: { OR: [{ id: userId }, legacy] } },
		],
	};
	const legacyUser = { AND: [active, legacy] };
	const [accountIds, zohoIds, legacyUserIds] = options.resolveIds
		? await Promise.all([
				db.mailboxAccount.findMany({ where: account, select: { id: true } }),
				db.zohoMailbox.findMany({ where: zohoMailbox, select: { id: true } }),
				db.user.findMany({ where: legacyUser, select: { id: true } }),
			]).then((results) =>
				results.map((rows) => ({ in: rows.map(({ id }) => id) })),
			)
		: [];
	const copy: Prisma.EmailMessageSyncWhereInput = {
		OR: [
			{ userId },
			{
				source: { not: "crm-distribution" },
				...(accountIds
					? { mailboxAccountId: accountIds }
					: { mailboxAccount: { is: account } }),
			},
			{
				source: { not: "crm-distribution" },
				mailboxAccountId: null,
				...(legacyUserIds ? { userId: legacyUserIds } : { user: legacyUser }),
			},
		],
	};
	return {
		...context,
		access: {
			account: accountIds ? { id: accountIds } : account,
			zohoMailbox: zohoIds ? { id: zohoIds } : zohoMailbox,
			copy,
		},
	};
}
