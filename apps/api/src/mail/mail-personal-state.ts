import { type Db, Prisma } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { requireWorkspaceRole } from "../crm/access";

type Flags = {
	isRead: boolean;
	starred: boolean;
	deletedAt: Date | null;
	archivedAt: Date | null;
};
export function personalMailWhere(
	userId: string | undefined,
	state:
		| "active"
		| "trash"
		| "unread"
		| "read"
		| "starred"
		| "unstarred"
		| "archived"
		| "unarchived",
): Prisma.EmailMessageWhereInput {
	if (!userId) return { id: { in: [] } };
	if (state === "archived")
		return { personalStates: { some: { userId, archivedAt: { not: null } } } };
	if (state === "unarchived")
		return { personalStates: { none: { userId, archivedAt: { not: null } } } };
	const flag =
		state === "active"
			? { deletedAt: null }
			: state === "trash"
				? { deletedAt: { not: null } }
				: state === "unread"
					? { isRead: false }
					: state === "read"
						? { isRead: true }
						: state === "unstarred"
							? { starred: false }
							: { starred: true };
	return {
		AND: [
			{ personalStates: { none: { userId, NOT: flag } } },
			{ OR: [flag, { personalStates: { some: { userId, ...flag } } }] },
		],
	};
}
export async function setPersonalMailState(
	db: Db,
	threadIds: string[],
	userId: string | undefined,
	patch: Partial<Flags>,
) {
	if (!userId) throw new ForbiddenException("A trusted user is required.");
	await requireWorkspaceRole(db, userId);
	await db.$transaction(
		async (tx) => {
			const rows = await tx.emailMessage.findMany({
				where: { threadId: { in: threadIds }, ...readableMailMessages(userId) },
				select: {
					id: true,
					threadId: true,
					isRead: true,
					starred: true,
					deletedAt: true,
				},
			});
			if (new Set(rows.map((row) => row.threadId)).size !== threadIds.length)
				throw new NotFoundException(
					"One or more mail conversations were not found.",
				);
			await tx.mailPersonalState.createMany({
				data: rows.map((row) => ({
					userId,
					messageId: row.id,
					isRead: row.isRead,
					starred: row.starred,
					deletedAt: row.deletedAt,
				})),
				skipDuplicates: true,
			});
			await tx.mailPersonalState.updateMany({
				where: { userId, messageId: { in: rows.map((row) => row.id) } },
				data: patch,
			});
		},
		{ timeout: 30000, maxWait: 10000 },
	);
}
export function personalProjection<
	T extends {
		isRead: boolean;
		starred: boolean;
		personalStates?: { isRead: boolean; starred: boolean; pinned?: boolean }[];
	},
>(row: T) {
	const { personalStates, ...value } = row;
	return {
		...value,
		isRead: personalStates?.[0]?.isRead ?? row.isRead,
		starred: personalStates?.[0]?.starred ?? row.starred,
		pinned: personalStates?.[0]?.pinned ?? false,
	};
}

export async function setPersonalMessagePin(
	db: Db,
	userId: string,
	messageId: string,
	pinned: boolean,
) {
	await requireWorkspaceRole(db, userId);
	return db.$transaction(async (tx) => {
		const message = await tx.emailMessage.findFirst({
			where: { id: messageId, ...readableMailMessages(userId) },
			select: { id: true, isRead: true, starred: true, deletedAt: true },
		});
		if (!message) throw new NotFoundException("Email message not found.");
		await tx.mailPersonalState.createMany({
			data: [
				{
					userId,
					messageId,
					isRead: message.isRead,
					starred: message.starred,
					deletedAt: message.deletedAt,
					pinned,
				},
			],
			skipDuplicates: true,
		});
		await tx.mailPersonalState.updateMany({
			where: { userId, messageId },
			data: { pinned },
		});
		return { pinned };
	});
}
