import { type Db, Prisma } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	ConflictException,
	Inject,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { ActivityStampService } from "../crm/activity-stamp.service";
import { InjectDatabase } from "../database/database.constants";
import { personalMailWhere } from "../mail/mail-personal-state";

@Injectable()
export class MailPurgeService {
	private readonly logger = new Logger(MailPurgeService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(ActivityStampService) private readonly stamp: ActivityStampService,
	) {}

	async purgeThreads(threadIds: string[], userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "mail", "purge");
		const ids = [...new Set(threadIds)];
		let result: {
			copies: number;
			messages: number;
			threads: number;
			targets: Awaited<ReturnType<ActivityStampService["targetsOf"]>>;
		};
		try {
			result = await this.db.$transaction(
				async (tx) => {
					const owned = await tx.emailMessage.findMany({
						where: { threadId: { in: ids }, AND: [ownMailMessages(userId)] },
						select: { id: true, threadId: true, rfcMessageId: true },
					});
					if (new Set(owned.map((row) => row.threadId)).size !== ids.length)
						throw new NotFoundException("邮件不存在或不是本人邮箱的邮件");
					const active = await tx.emailMessage.count({
						where: {
							id: { in: owned.map((row) => row.id) },
							AND: [personalMailWhere(userId, "active")],
						},
					});
					if (active)
						throw new ConflictException("请先将邮件移入回收站，再彻底删除");
					const messageIds = owned.map((row) => row.id);
					await tx.mailCopyDeletion.createMany({
						data: [...new Set(owned.map((row) => row.rfcMessageId))].map(
							(rfcMessageId) => ({ userId, rfcMessageId }),
						),
						skipDuplicates: true,
					});
					const copies = await tx.emailMessageSync.deleteMany({
						where: { userId, messageId: { in: messageIds } },
					});
					await tx.emailMessage.updateMany({
						where: { id: { in: messageIds }, syncedByUserId: userId },
						data: { syncedByUserId: null },
					});
					await tx.mailPersonalState.deleteMany({
						where: { userId, messageId: { in: messageIds } },
					});
					const orphaned = await tx.emailMessage.findMany({
						where: {
							id: { in: messageIds },
							syncedByUserId: null,
							syncs: { none: {} },
						},
						select: { id: true },
					});
					await tx.emailMessage.deleteMany({
						where: {
							id: { in: orphaned.map((row) => row.id) },
							syncedByUserId: null,
							syncs: { none: {} },
						},
					});
					const empty: string[] = [];
					for (const threadId of ids) {
						const stats = await tx.emailMessage.aggregate({
							where: { threadId },
							_count: { _all: true },
							_min: { sentAt: true },
							_max: { sentAt: true },
						});
						if (stats._count._all === 0) {
							empty.push(threadId);
							continue;
						}
						if (!stats._min.sentAt || !stats._max.sentAt) continue;
						await tx.emailThread.update({
							where: { id: threadId },
							data: {
								messageCount: stats._count._all,
								firstMessageAt: stats._min.sentAt,
								lastMessageAt: stats._max.sentAt,
							},
						});
					}
					const targets = await this.stamp.targetsOf(
						{ emailThreadId: { in: empty } },
						tx,
					);
					await tx.emailThread.deleteMany({ where: { id: { in: empty } } });
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "mail.purge",
							targetId: userId,
							after: {
								threads: ids.length,
								copies: copies.count,
								messages: orphaned.length,
								emptiedThreads: empty.length,
							},
						},
					});
					return {
						copies: copies.count,
						messages: orphaned.length,
						threads: empty.length,
						targets,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("邮件已变化，请刷新后重试");
			throw error;
		}
		try {
			await this.stamp.recomputeMany(result.targets);
		} catch (error) {
			this.logger.error(
				{ message: "Activity stamps not recomputed after mail purge" },
				error instanceof Error ? error.stack : String(error),
			);
		}
		this.logger.log({
			message: "Mail copies purged",
			userId,
			copies: result.copies,
			messages: result.messages,
		});
		return { purged: ids.length };
	}
}
