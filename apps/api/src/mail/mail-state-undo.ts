import { createHmac, timingSafeEqual } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";

const stateSchema = z.object({
	messageId: z.string(),
	isRead: z.boolean(),
	starred: z.boolean(),
	deletedAt: z.string().datetime().nullable(),
	archivedAt: z.string().datetime().nullable(),
	updatedAt: z.string().datetime(),
});
const receiptSchema = z.object({
	userId: z.string(),
	expires: z.number(),
	states: z.array(stateSchema).min(1).max(2000),
});
export const undoMailStateInput = z.object({
	token: z.string().min(1).max(1000000),
});
export type MailStateAction =
	| "read"
	| "unread"
	| "star"
	| "unstar"
	| "trash"
	| "restore"
	| "archive"
	| "unarchive";
function signature(value: string) {
	const secret = process.env.BETTER_AUTH_SECRET;
	return secret
		? createHmac("sha256", secret)
				.update(`mail-undo:${value}`)
				.digest("base64url")
		: null;
}
export async function applyUndoableMailState(
	db: Db,
	userId: string,
	threadIds: string[],
	action: MailStateAction,
	messageSelection = false,
) {
	await requireWorkspaceRole(db, userId);
	await new AccessService(db).assert(
		userId,
		"mail",
		action === "trash" || action === "restore" ? "delete" : "update",
	);
	const ids = [...new Set(threadIds)];
	const patch =
		action === "read" || action === "unread"
			? { isRead: action === "read" }
			: action === "star" || action === "unstar"
				? { starred: action === "star" }
				: action === "archive" || action === "unarchive"
					? { archivedAt: action === "archive" ? new Date() : null }
					: { deletedAt: action === "trash" ? new Date() : null };
	const states = await db.$transaction(
		async (tx) => {
			const messages = await tx.emailMessage.findMany({
				where: {
					...(messageSelection
						? { id: { in: ids } }
						: { threadId: { in: ids } }),
					...readableMailMessages(userId),
				},
				select: {
					id: true,
					threadId: true,
					isRead: true,
					starred: true,
					deletedAt: true,
				},
			});
			if (
				new Set(
					messages.map((message) =>
						messageSelection ? message.id : message.threadId,
					),
				).size !== ids.length
			)
				throw new NotFoundException(
					"One or more mail conversations were not found.",
				);
			const messageIds = messages.map((message) => message.id);
			await tx.mailPersonalState.createMany({
				data: messages.map((message) => ({
					userId,
					messageId: message.id,
					isRead: message.isRead,
					starred: message.starred,
					deletedAt: message.deletedAt,
				})),
				skipDuplicates: true,
			});
			await tx.$queryRaw(
				Prisma.sql`SELECT "messageId" FROM "mailPersonalState" WHERE "userId" = ${userId} AND "messageId" IN (${Prisma.join(messageIds)}) ORDER BY "messageId" FOR UPDATE`,
			);
			const before = await tx.mailPersonalState.findMany({
				where: { userId, messageId: { in: messageIds } },
			});
			const updatedAt = new Date(
				Math.max(
					Date.now(),
					...before.map((state) => state.updatedAt.getTime() + 1),
				),
			);
			await tx.mailPersonalState.updateMany({
				where: { userId, messageId: { in: messageIds } },
				data: { ...patch, updatedAt },
			});
			const after = await tx.mailPersonalState.findMany({
				where: { userId, messageId: { in: messageIds } },
			});
			const versions = new Map(
				after.map((state) => [state.messageId, state.updatedAt.toISOString()]),
			);
			return before.map((state) => ({
				messageId: state.messageId,
				isRead: state.isRead,
				starred: state.starred,
				deletedAt: state.deletedAt?.toISOString() ?? null,
				archivedAt: state.archivedAt?.toISOString() ?? null,
				updatedAt: versions.get(state.messageId) ?? "",
			}));
		},
		{ timeout: 30000, maxWait: 10000 },
	);
	const payload = Buffer.from(
		JSON.stringify({ userId, expires: Date.now() + 30000, states }),
	).toString("base64url");
	const signed = signature(payload);
	return {
		updated: ids.length,
		undoToken: signed && states.length <= 2000 ? `${payload}.${signed}` : null,
	};
}
export async function undoMailState(db: Db, userId: string, token: string) {
	await requireWorkspaceRole(db, userId);
	const parts = token.split(".");
	const [payload, supplied] = parts;
	const expected = payload ? signature(payload) : null;
	if (
		!payload ||
		!expected ||
		!supplied ||
		parts.length !== 2 ||
		supplied.length !== expected.length ||
		!timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
	)
		throw new ForbiddenException("Invalid mail undo receipt.");
	let receipt: z.infer<typeof receiptSchema>;
	try {
		receipt = receiptSchema.parse(
			JSON.parse(Buffer.from(payload, "base64url").toString()),
		);
	} catch {
		throw new ForbiddenException("Invalid mail undo receipt.");
	}
	if (receipt.userId !== userId)
		throw new ForbiddenException("This undo belongs to another user.");
	if (receipt.expires < Date.now())
		throw new ConflictException("The undo window has expired.");
	await db.$transaction(
		async (tx) => {
			if (
				(await tx.emailMessage.count({
					where: {
						id: { in: receipt.states.map((state) => state.messageId) },
						...readableMailMessages(userId),
					},
				})) !== receipt.states.length
			)
				throw new NotFoundException(
					"Mail access changed; undo is unavailable.",
				);
			for (const state of [...receipt.states].sort((a, b) =>
				a.messageId.localeCompare(b.messageId),
			)) {
				const result = await tx.mailPersonalState.updateMany({
					where: {
						userId,
						messageId: state.messageId,
						updatedAt: new Date(state.updatedAt),
					},
					data: {
						isRead: state.isRead,
						starred: state.starred,
						deletedAt: state.deletedAt ? new Date(state.deletedAt) : null,
						archivedAt: state.archivedAt ? new Date(state.archivedAt) : null,
						updatedAt: new Date(
							Math.max(Date.now(), new Date(state.updatedAt).getTime() + 1),
						),
					},
				});
				if (result.count !== 1)
					throw new ConflictException(
						"Mail state changed after this action. Undo was not applied.",
					);
			}
		},
		{ timeout: 30000, maxWait: 10000 },
	);
	return { restored: receipt.states.length };
}
