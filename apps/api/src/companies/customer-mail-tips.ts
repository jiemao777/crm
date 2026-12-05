import { type Db, Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

export const customerMailTipsInput = z.object({
	companyId: z.string().min(1),
	cursor: z.string().max(2000).optional(),
});

const cursorSchema = z
	.object({
		companyId: z.string(),
		userId: z.string(),
		asOf: z.string().datetime(),
		enrolledAt: z.string().datetime(),
		threadId: z.string().min(1),
	})
	.strict();

export async function listCustomerMailTips(
	db: Db,
	companyId: string,
	userId: string,
	eligible: Prisma.EmailMessageWhereInput,
	cursor?: string,
) {
	let boundary: z.infer<typeof cursorSchema> | undefined;
	if (cursor) {
		try {
			boundary = cursorSchema.parse(
				JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
			);
			if (
				boundary.companyId !== companyId ||
				boundary.userId !== userId ||
				new Date(boundary.asOf).getTime() > Date.now()
			)
				throw new Error("Cursor scope mismatch");
		} catch {
			throw new BadRequestException("Tips 分页已失效，请刷新后重试");
		}
	}
	const asOf = boundary ? new Date(boundary.asOf) : new Date();
	const messages: Prisma.EmailMessageWhereInput = {
		AND: [
			eligible,
			{ personalStates: { none: { userId, deletedAt: { not: null } } } },
		],
	};
	const where: Prisma.MailWorkWhereInput = {
		ownerId: userId,
		thread: { companyId, messages: { some: messages } },
		AND: [
			{ OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: asOf } }] },
			{
				OR: [
					{ status: "NEEDS_REPLY" },
					{ status: "WAITING", followUpAt: { lte: asOf } },
				],
			},
			{ enrolledAt: { lte: asOf } },
		],
	};
	return db.$transaction(
		async (tx) => {
			const total = await tx.mailWork.count({ where });
			const rows = await tx.mailWork.findMany({
				where: {
					AND: [
						where,
						...(boundary
							? [
									{
										OR: [
											{ enrolledAt: { lt: new Date(boundary.enrolledAt) } },
											{
												enrolledAt: new Date(boundary.enrolledAt),
												threadId: { lt: boundary.threadId },
											},
										],
									},
								]
							: []),
					],
				},
				orderBy: [{ enrolledAt: "desc" }, { threadId: "desc" }],
				take: 11,
				select: {
					threadId: true,
					status: true,
					followUpAt: true,
					enrolledAt: true,
					thread: {
						select: {
							messages: {
								where: messages,
								orderBy: [{ sentAt: "desc" }, { id: "desc" }],
								take: 1,
								select: {
									id: true,
									subject: true,
									fromEmail: true,
									fromName: true,
									sentAt: true,
								},
							},
						},
					},
				},
			});
			const page = rows.slice(0, 10);
			const last = page.at(-1);
			return {
				total,
				asOf: asOf.toISOString(),
				rows: page.map((row) => ({
					threadId: row.threadId,
					needsReply: row.status === "NEEDS_REPLY",
					overdue: !!row.followUpAt && row.followUpAt <= asOf,
					followUpAt: row.followUpAt?.toISOString() ?? null,
					message: row.thread.messages[0] ?? null,
				})),
				nextCursor:
					rows.length > 10 && last
						? Buffer.from(
								JSON.stringify({
									companyId,
									userId,
									asOf: asOf.toISOString(),
									enrolledAt: last.enrolledAt.toISOString(),
									threadId: last.threadId,
								}),
							).toString("base64url")
						: null,
			};
		},
		{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
	);
}
