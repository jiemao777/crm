import type { Prisma } from "./generated/prisma/client";
import { WORKSPACE_ID } from "./workspace";

type Reader = Pick<
	Prisma.TransactionClient,
	"customerActivitySettings" | "company" | "contact"
>;

export async function customerActivityNonFollowerMail(db: Reader) {
	const settings = await db.customerActivitySettings.findUnique({
		where: { id: WORKSPACE_ID },
		select: { nonFollowerMail: true },
	});
	return settings?.nonFollowerMail ?? false;
}

export function followerMailMessages(
	userIds: string[],
): Prisma.EmailMessageWhereInput {
	return {
		OR: [
			{ syncedByUserId: { in: userIds } },
			{ syncs: { some: { userId: { in: userIds } } } },
		],
	};
}

export function customerActivityMailTrailBoundary(): Prisma.EmailMessageWhereInput {
	return {
		thread: {
			dealId: null,
			OR: [{ activity: null }, { activity: { dealId: null } }],
		},
	};
}

export async function customerActivityMailScope(
	db: Reader,
	anchor: { companyId?: string | null; contactId?: string | null },
): Promise<Prisma.EmailMessageWhereInput | null> {
	const boundary = customerActivityMailTrailBoundary();
	if (await customerActivityNonFollowerMail(db)) return boundary;
	const companyId =
		anchor.companyId ??
		(anchor.contactId
			? (
					await db.contact.findUnique({
						where: { id: anchor.contactId },
						select: { companyId: true },
					})
				)?.companyId
			: null);
	if (!companyId) return boundary;
	const company = await db.company.findUnique({
		where: { id: companyId },
		select: {
			ownerId: true,
			poolState: true,
			followingMembers: { select: { userId: true } },
		},
	});
	if (!company) return boundary;
	if (company.poolState === "PUBLIC") return { id: { in: [] } };
	return {
		AND: [
			boundary,
			followerMailMessages([
				...new Set(
					[
						company.ownerId,
						...company.followingMembers.map((row) => row.userId),
					].filter((id): id is string => id !== null),
				),
			]),
		],
	};
}
