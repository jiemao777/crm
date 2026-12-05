import { type Db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { Injectable } from "@nestjs/common";
import type { z } from "zod";
import { requireWorkspaceAdmin } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type {
	mailBindingListOutput,
	mailCustomerCreationListOutput,
} from "./mail-admin.contracts";

type MailBindings = z.infer<typeof mailBindingListOutput>;
type MailCustomerCreation = z.infer<typeof mailCustomerCreationListOutput>;
const pageSize = 20;

@Injectable()
export class MailAdminService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async bindings(
		userId: string,
		page: number,
		q: string,
	): Promise<MailBindings> {
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceAdmin(tx, userId);
				const accounts = Prisma.sql`
				FROM "mailboxAccount" b
				JOIN "user" u ON u.id = b."userId"
				WHERE EXISTS (
					SELECT 1 FROM member m WHERE m."userId" = u.id AND m."organizationId" = ${WORKSPACE_ID}
				)
				AND (${q} = '' OR strpos(lower(b.email), lower(${q})) > 0 OR strpos(lower(u.name), lower(${q})) > 0)
			`;
				const rows = await tx.$queryRaw<
					(Omit<MailBindings["rows"][number], "manageAccountId"> & {
						manageAccountId: string | null;
					})[]
				>`
					SELECT b.email, u.name AS owner, CASE WHEN b."userId" = ${userId} THEN b.id END AS "manageAccountId", CASE
					WHEN u."disabledAt" IS NULL AND b.enabled AND b.status IN ('IDLE', 'RUNNING')
						AND coalesce(btrim(b."lastError"), '') = '' THEN 'NORMAL'
					ELSE 'ABNORMAL'
				END AS status
				${accounts}
				ORDER BY lower(b.email), b.id
				LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
			`;
				const [count] = await tx.$queryRaw<
					[{ count: bigint }]
				>`SELECT count(*) AS count ${accounts}`;
				return {
					rows: rows.map(({ manageAccountId, ...row }) =>
						manageAccountId ? { ...row, manageAccountId } : row,
					),
					total: Number(count.count),
					pageSize,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async customerCreation(
		userId: string,
		page: number,
		q: string,
	): Promise<MailCustomerCreation> {
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceAdmin(tx, userId);
				const accounts = Prisma.sql`
					WITH accounts AS (
						SELECT id, "userId", email, provider, "legacyZohoMailboxId", "autoCreate"
						FROM "mailboxAccount"
						UNION ALL
						SELECT z.id, z."userId", lower(z.email), 'ZOHO', z.id, z."autoCreate"
						FROM "zohoMailbox" z
						WHERE NOT EXISTS (
							SELECT 1 FROM "mailboxAccount" b WHERE b."legacyZohoMailboxId" = z.id
						)
					)
					SELECT b.id, b.email, u.name AS owner, b."userId", b.provider,
						b."legacyZohoMailboxId", b."autoCreate"
					FROM accounts b
					JOIN "user" u ON u.id = b."userId"
					WHERE EXISTS (
						SELECT 1 FROM member m WHERE m."userId" = u.id AND m."organizationId" = ${WORKSPACE_ID}
					)
					AND (${q} = '' OR strpos(lower(b.email), lower(${q})) > 0 OR strpos(lower(u.name), lower(${q})) > 0)
				`;
				const rows = await tx.$queryRaw<MailCustomerCreation["rows"]>`
					SELECT b.email, b.owner, COALESCE(
						z."autoCreate",
						CASE WHEN b.provider = 'GMAIL' THEN (
							SELECT bool_or(s."autoCreate") FROM "mailboxSync" s
							WHERE s."userId" = b."userId" AND s."mailboxAccountId" = b.id
							AND (s.source = 'gmail' OR s.source = 'gmail:' || b.id)
						) END,
						b."autoCreate"
					) AS "autoCreate"
					FROM (${accounts}) b
					LEFT JOIN "zohoMailbox" z ON z.id = b."legacyZohoMailboxId" AND z."userId" = b."userId"
					ORDER BY lower(b.email), b.id, b.provider
					LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
				`;
				const [count] = await tx.$queryRaw<
					[{ count: bigint }]
				>`SELECT count(*) AS count FROM (${accounts}) b`;
				return { rows, total: Number(count.count), pageSize };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}
}
