import { type Db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { currentAccess, withAccess } from "../access/access-context";
import { changeMailboxPermissions } from "../access/mailbox-permission-lifecycle";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";

function recipientMailboxes(
	db: Pick<Db, "mailboxAccount">,
	where: Prisma.MailboxAccountWhereInput,
) {
	const scope = {
		enabled: true,
		user: {
			disabledAt: null,
			members: { some: { organizationId: WORKSPACE_ID } },
		},
		...where,
	};
	const read = () =>
		db.mailboxAccount.findMany({
			where: scope,
			select: { id: true, email: true, userId: true },
			orderBy: [{ legacyDefault: "desc" }, { createdAt: "asc" }, { id: "asc" }],
		});
	const context = currentAccess();
	return context
		? withAccess(
				{ ...context, scopes: { ...context.scopes, MailboxAccount: scope } },
				read,
			)
		: read();
}

export function assertInquiryRecipientAccess(
	access: AccessService,
	userId: string,
) {
	return access.assertActions(userId, "mail", ["read", "send"]);
}

function ownedSourceMail(userId: string): Prisma.EmailMessageWhereInput {
	return {
		OR: [
			{ syncedByUserId: userId, syncs: { none: { userId } } },
			{
				syncs: {
					some: {
						userId,
						source: { not: "crm-distribution" },
						providerDeletedAt: null,
					},
				},
			},
		],
	};
}

type DistributionTransactionHooks = {
	before: (tx: Prisma.TransactionClient) => Promise<void>;
	after: (
		tx: Prisma.TransactionClient,
		created: {
			receiptId: string;
			copyId: string;
			auditId: string;
			messageId: string;
			recipientId: string;
			personalStateCreated: boolean;
		},
	) => Promise<void>;
};

@Injectable()
export class MailSharingService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async distributionOptions(userId: string, messageId: string) {
		await new AccessService(this.db).assert(userId, "mail", "share");
		const message = await this.db.emailMessage.findFirst({
			where: { id: messageId, ...ownedSourceMail(userId) },
			select: { id: true },
		});
		if (!message) throw new NotFoundException("只能分发自己邮箱中的邮件。");
		const [users, teams, assignments, delivered, mailboxes] = await Promise.all(
			[
				this.db.user.findMany({
					where: {
						id: { not: userId },
						disabledAt: null,
						members: { some: { organizationId: WORKSPACE_ID } },
					},
					select: {
						id: true,
						name: true,
					},
					orderBy: [{ name: "asc" }, { id: "asc" }],
				}),
				this.db.accessTeam.findMany({
					select: { id: true, name: true, parentId: true },
					orderBy: { name: "asc" },
				}),
				this.db.accessMember.findMany({
					select: { userId: true, teamIds: true },
				}),
				this.db.mailDistribution.findMany({
					where: { messageId },
					select: { recipientId: true },
				}),
				recipientMailboxes(this.db, { userId: { not: userId } }),
			],
		);
		return {
			teams,
			members: users.map((user) => {
				const mailbox = mailboxes.find((row) => row.userId === user.id);
				return {
					id: user.id,
					name: user.name,
					email: mailbox?.email ?? null,
					mailboxId: mailbox?.id ?? null,
					teamIds:
						assignments.find((row) => row.userId === user.id)?.teamIds ?? [],
					distributed: delivered.some((row) => row.recipientId === user.id),
				};
			}),
		};
	}

	async grantMessage(
		userId: string,
		messageId: string,
		recipients: { userId: string; mailboxId: string | null }[],
		markRead = false,
		hooks?: DistributionTransactionHooks,
	) {
		await new AccessService(this.db).assert(userId, "mail", "share");
		if (
			new Set(recipients.map((row) => row.userId)).size !== recipients.length ||
			recipients.some((row) => row.userId === userId) ||
			(hooks && recipients.length !== 1)
		)
			throw new BadRequestException("请选择不重复的其他成员。");
		return this.db.$transaction(
			(tx) =>
				this.grantMessageInTransaction(
					tx,
					userId,
					messageId,
					recipients,
					markRead,
					hooks,
				),
			{
				timeout: 30000,
				...(hooks ? { isolationLevel: "Serializable" as const } : {}),
			},
		);
	}

	async grantMessageInTransaction(
		tx: Prisma.TransactionClient,
		userId: string,
		messageId: string,
		recipients: { userId: string; mailboxId: string | null }[],
		markRead = false,
		hooks?: DistributionTransactionHooks,
	) {
		if (
			new Set(recipients.map((row) => row.userId)).size !== recipients.length ||
			recipients.some((row) => row.userId === userId) ||
			(hooks && recipients.length !== 1)
		)
			throw new BadRequestException("请选择不重复的其他成员。");
		await tx.accessPolicy.createMany({
			data: [{ id: WORKSPACE_ID }],
			skipDuplicates: true,
		});
		await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
		const ids = [userId, ...recipients.map((row) => row.userId)].sort();
		await tx.$queryRaw(
			Prisma.sql`SELECT id FROM "user" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`,
		);
		const mailboxIds = recipients
			.flatMap((row) => (row.mailboxId ? [row.mailboxId] : []))
			.sort();
		if (mailboxIds.length)
			await tx.$queryRaw(
				Prisma.sql`SELECT id FROM "mailboxAccount" WHERE id IN (${Prisma.join(mailboxIds)}) ORDER BY id FOR UPDATE`,
			);
		await new AccessService(tx as Db).assert(userId, "mail", "share");
		if (hooks) await hooks.before(tx);
		const message = await tx.emailMessage.findFirst({
			where: { id: messageId, ...ownedSourceMail(userId) },
			select: { id: true },
		});
		if (!message) throw new NotFoundException("只能分发自己邮箱中的邮件。");
		let delivered = 0;
		for (const recipient of recipients) {
			const created = await this.deliverCopy(
				tx,
				userId,
				messageId,
				recipient,
				markRead,
			);
			if (!created) continue;
			if (hooks) await hooks.after(tx, created);
			delivered++;
		}
		return { delivered, alreadyDelivered: recipients.length - delivered };
	}

	async deliverInquiry(
		tx: Prisma.TransactionClient,
		actorId: string,
		messageId: string,
		recipientId: string,
	) {
		await new AccessService(tx as Db).assert(
			actorId,
			"website_inquiry",
			"assign",
		);
		const form = await tx.websiteInquiry.findUniqueOrThrow({
			where: { messageId },
		});
		await assertInquiryRecipientAccess(
			new AccessService(tx as Db),
			recipientId,
		);
		if (recipientId === form.sourceOwnerId) return null;
		const [mailbox] = await recipientMailboxes(tx, { userId: recipientId });
		return this.deliverCopy(
			tx,
			actorId,
			messageId,
			{ userId: recipientId, mailboxId: mailbox?.id ?? null },
			false,
		);
	}

	private async deliverCopy(
		tx: Prisma.TransactionClient,
		userId: string,
		messageId: string,
		recipient: { userId: string; mailboxId: string | null },
		markRead: boolean,
	) {
		await requireWorkspaceRole(tx, recipient.userId);
		const member = await tx.user.findFirst({
			where: {
				id: recipient.userId,
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
			select: { id: true },
		});
		if (!member) throw new BadRequestException("成员已停用或不在工作区。");
		const [mailbox] = recipient.mailboxId
			? await recipientMailboxes(tx, {
					id: recipient.mailboxId,
					userId: recipient.userId,
				})
			: [];
		if (recipient.mailboxId && !mailbox)
			throw new BadRequestException("成员邮箱已变更，请刷新后重新选择。");
		const receipt = await tx.mailDistribution.findUnique({
			where: {
				messageId_recipientId: {
					messageId,
					recipientId: recipient.userId,
				},
			},
		});
		if (receipt) return null;
		const createdReceipt = await tx.mailDistribution.create({
			data: {
				messageId,
				actorId: userId,
				recipientId: recipient.userId,
				mailboxId: mailbox?.id ?? null,
			},
		});
		const createdCopy = await tx.emailMessageSync.create({
			data: {
				messageId,
				userId: recipient.userId,
				source: "crm-distribution",
				inbox: true,
				direction: "INBOUND",
				providerSent: false,
				mailboxAccountId: mailbox?.id ?? null,
				mailboxAddress: mailbox?.email ?? null,
			},
		});
		const createdState = await tx.mailPersonalState.createMany({
			data: [
				{
					userId: recipient.userId,
					messageId,
					isRead: markRead,
					starred: false,
				},
			],
			skipDuplicates: true,
		});
		const createdAudit = await tx.accessAudit.create({
			data: {
				actorId: userId,
				action: "mail.distribute",
				targetId: messageId,
				after: {
					recipientId: recipient.userId,
					mailboxId: mailbox?.id ?? null,
				},
			},
		});
		return {
			receiptId: createdReceipt.id,
			copyId: createdCopy.id,
			auditId: createdAudit.id,
			messageId,
			recipientId: recipient.userId,
			personalStateCreated: createdState.count === 1,
		};
	}

	async list(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const [given, received] = await Promise.all([
			this.db.mailboxShare.findMany({
				where: { ownerId: userId },
				select: {
					recipient: { select: { id: true, name: true, email: true } },
					createdAt: true,
				},
				orderBy: { createdAt: "asc" },
			}),
			this.db.mailboxShare.findMany({
				where: {
					recipientId: userId,
					owner: { members: { some: { organizationId: WORKSPACE_ID } } },
				},
				select: {
					owner: { select: { id: true, name: true, email: true } },
					createdAt: true,
				},
				orderBy: { createdAt: "asc" },
			}),
		]);
		return { given, received };
	}

	async grant(userId: string, recipientId: string) {
		await new AccessService(this.db).assert(userId, "mail", "share");
		await requireWorkspaceRole(this.db, userId);
		if (userId === recipientId)
			throw new BadRequestException("Choose a colleague, not yourself.");
		await requireWorkspaceRole(this.db, recipientId);
		await changeMailboxPermissions(
			this.db,
			{
				actorId: userId,
				ownerId: userId,
				recipientId,
				action: "mailbox.share",
			},
			async (tx) => {
				const where = { ownerId: userId, recipientId };
				const before = await tx.accessMailboxGrant.findUnique({
					where: { ownerId_recipientId: where },
				});
				const legacy = await tx.mailboxShare.findUnique({
					where: { ownerId_recipientId: where },
				});
				await tx.mailboxShare.upsert({
					where: { ownerId_recipientId: where },
					create: where,
					update: {},
				});
				const after = await tx.accessMailboxGrant.upsert({
					where: { ownerId_recipientId: where },
					create: { ...where, canRead: true, canDownload: true, version: 1 },
					update: {
						canRead: true,
						canDownload: true,
						version: { increment: 1 },
					},
				});
				return {
					result: undefined,
					before:
						before ??
						(legacy
							? { canRead: true, canSend: false, canDownload: true }
							: undefined),
					after,
				};
			},
		);
		return this.list(userId);
	}

	async revoke(userId: string, recipientId: string) {
		await new AccessService(this.db).assert(userId, "mail", "share");
		await requireWorkspaceRole(this.db, userId);
		await changeMailboxPermissions(
			this.db,
			{
				actorId: userId,
				ownerId: userId,
				recipientId,
				action: "mailbox.revoke",
			},
			async (tx) => {
				const where = { ownerId: userId, recipientId };
				const before = await tx.accessMailboxGrant.findUnique({
					where: { ownerId_recipientId: where },
				});
				const legacy = await tx.mailboxShare.findUnique({
					where: { ownerId_recipientId: where },
				});
				if (
					!legacy &&
					(!before || !(before.canRead || before.canSend || before.canDownload))
				)
					throw new NotFoundException("This mailbox share no longer exists.");
				await tx.mailboxShare.deleteMany({ where });
				const after = await tx.accessMailboxGrant.upsert({
					where: { ownerId_recipientId: where },
					create: {
						...where,
						canRead: false,
						canSend: false,
						canDownload: false,
						version: 1,
					},
					update: {
						canRead: false,
						canSend: false,
						canDownload: false,
						version: { increment: 1 },
					},
				});
				return {
					result: undefined,
					before: before ?? {
						canRead: true,
						canSend: false,
						canDownload: true,
					},
					after,
				};
			},
		);
		return this.list(userId);
	}
}
