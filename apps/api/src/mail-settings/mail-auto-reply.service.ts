import { type Db, Prisma } from "@crm/db";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import type { z } from "zod";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import {
	mailAutoReplyScopeInput,
	saveMailAutoReplyInput,
} from "./mail-auto-reply.contracts";

@Injectable()
export class MailAutoReplyService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async preference(
		userId: string,
		raw: z.input<typeof mailAutoReplyScopeInput>,
	) {
		const input = mailAutoReplyScopeInput.parse(raw);
		return this.db.$transaction(async (tx) => {
			await this.ownedAccount(tx, userId, input.mailboxAccountId);
			const row = await tx.mailAutoReplyPreference.findUnique({
				where: { mailboxAccountId: input.mailboxAccountId },
			});
			return this.values(row);
		});
	}

	async save(userId: string, raw: z.input<typeof saveMailAutoReplyInput>) {
		const input = saveMailAutoReplyInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await this.ownedAccount(tx, userId, input.mailboxAccountId);
					if (input.enabled)
						await assertMailboxAccount(
							tx,
							userId,
							input.mailboxAccountId,
							"send",
						);
					const row = await tx.mailAutoReplyPreference.findUnique({
						where: { mailboxAccountId: input.mailboxAccountId },
					});
					if ((row?.version ?? null) !== input.expectedVersion)
						throw new ConflictException("外出回复设置已变化，请刷新后重试");
					const before = this.values(row);
					if (
						before.enabled === input.enabled &&
						before.subject === input.subject &&
						before.body === input.body
					)
						return before;
					const data = {
						enabled: input.enabled,
						enabledAt: input.enabled ? (row?.enabledAt ?? new Date()) : null,
						subject: input.subject,
						body: input.body,
					};
					const saved = row
						? await tx.mailAutoReplyPreference.update({
								where: { mailboxAccountId: input.mailboxAccountId },
								data: { ...data, version: { increment: 1 } },
							})
						: await tx.mailAutoReplyPreference.create({
								data: { ...data, mailboxAccountId: input.mailboxAccountId },
							});
					if (!input.enabled)
						await tx.mailAutoReplyDelivery.updateMany({
							where: {
								mailboxAccountId: input.mailboxAccountId,
								status: { in: ["PENDING", "SENDING"] },
								attemptId: null,
							},
							data: { status: "CANCELED", leaseId: null, leaseUntil: null },
						});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							targetId: input.mailboxAccountId,
							action: "mail_auto_reply.preference_saved",
							before: { enabled: before.enabled, version: before.version },
							after: { enabled: saved.enabled, version: saved.version },
						},
					});
					return this.values(saved);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2034"].includes(error.code)
			)
				throw new ConflictException("外出回复设置已变化，请刷新后重试");
			throw error;
		}
	}

	private async ownedAccount(
		tx: Prisma.TransactionClient,
		userId: string,
		accountId: string,
	) {
		await requireWorkspaceRole(tx as Db, userId);
		const account = await assertMailboxAccount(tx, userId, accountId, "read");
		if (account.userId !== userId)
			throw new ForbiddenException("只能配置本人邮箱的外出回复");
	}

	private values(
		row: {
			enabled: boolean;
			subject: string;
			body: string;
			version: number;
		} | null,
	) {
		return {
			enabled: row?.enabled ?? false,
			subject: row?.subject ?? "",
			body: row?.body ?? "",
			version: row?.version ?? null,
		};
	}
}
