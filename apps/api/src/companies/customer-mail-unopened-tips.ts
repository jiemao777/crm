import { type Db, Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

export const UNOPENED_TIP_DELAY_MS = 2 * 24 * 60 * 60 * 1000;

const cursorSchema = z
	.object({
		companyId: z.string(),
		userId: z.string(),
		asOf: z.string().datetime(),
		sentAt: z.string().datetime(),
		trackingId: z.string().min(1),
	})
	.strict();

type Row = {
	trackingId: string;
	subject: string | null;
	sentAt: Date;
	threadId: string | null;
	recipients: string[];
};

export async function listCustomerUnopenedMailTips(
	db: Db,
	companyId: string,
	userId: string,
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
	const cutoff = new Date(asOf.getTime() - UNOPENED_TIP_DELAY_MS);
	const eligible = Prisma.sql`
		FROM "mailTracking" t
		JOIN "emailSendAttempt" a ON a.id = t."attemptId"
		WHERE t."userId" = ${userId}
			AND a."userId" = ${userId}
			AND a.outcome IN ('ACCEPTED', 'PARTIAL')
			AND t."openCount" = 0
			AND NOT EXISTS (SELECT 1 FROM "mailTrackingEvent" e WHERE e."trackingId" = t.id)
			AND coalesce(a."finishedAt", a."startedAt") <= ${cutoff}
			AND EXISTS (
				SELECT 1 FROM unnest(a.accepted) AS recipient
				JOIN contact c ON lower(c.email) = lower(recipient)
				WHERE c."companyId" = ${companyId}
			)`;
	const after = boundary
		? Prisma.sql`AND (coalesce(a."finishedAt", a."startedAt") < ${new Date(boundary.sentAt)} OR (coalesce(a."finishedAt", a."startedAt") = ${new Date(boundary.sentAt)} AND t.id < ${boundary.trackingId}))`
		: Prisma.empty;
	return db.$transaction(
		async (tx) => {
			const [count] = await tx.$queryRaw<{ total: number }[]>`
				SELECT count(*)::int AS total ${eligible}`;
			const rows = await tx.$queryRaw<Row[]>`
				SELECT
					t.id AS "trackingId",
					a.snapshot->>'subject' AS subject,
					coalesce(a."finishedAt", a."startedAt") AS "sentAt",
					a."archivedThreadId" AS "threadId",
					ARRAY(
						SELECT DISTINCT lower(recipient) FROM unnest(a.accepted) AS recipient
						WHERE lower(recipient) IN (
							SELECT lower(c.email) FROM contact c
							WHERE c."companyId" = ${companyId} AND c.email IS NOT NULL
						)
						ORDER BY 1
					) AS recipients
				${eligible}
				${after}
				ORDER BY "sentAt" DESC, t.id DESC
				LIMIT 11`;
			const page = rows.slice(0, 10);
			const last = page.at(-1);
			return {
				total: count?.total ?? 0,
				asOf: asOf.toISOString(),
				rows: page.map((row) => ({
					trackingId: row.trackingId,
					subject: row.subject,
					sentAt: row.sentAt.toISOString(),
					threadId: row.threadId,
					recipients: row.recipients,
				})),
				nextCursor:
					rows.length > 10 && last
						? Buffer.from(
								JSON.stringify({
									companyId,
									userId,
									asOf: asOf.toISOString(),
									sentAt: last.sentAt.toISOString(),
									trackingId: last.trackingId,
								}),
							).toString("base64url")
						: null,
			};
		},
		{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
	);
}
