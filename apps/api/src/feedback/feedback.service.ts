import { type Db, type Prisma } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type {
	feedbackCreateInput,
	feedbackListInput,
	feedbackUpdateInput,
} from "./feedback.contracts";

const MAX_ATTACHMENTS = 5;
const ALLOWED_IMAGE_MIME = /^image\/(png|jpeg|jpg|webp|gif)$/i;

const userSelect = { id: true, name: true } as const;
const attachmentSelect = {
	id: true,
	name: true,
	mimeType: true,
	byteSize: true,
	createdAt: true,
} as const;

type StoredAttachment = {
	name: string;
	mimeType: string;
	byteSize: number;
	sha256: string;
	storageKey: string;
};

@Injectable()
export class FeedbackService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async role(userId: string) {
		return requireWorkspaceRole(this.db, userId);
	}

	async unreadSummary(userId: string) {
		const wsRole = await this.role(userId);
		const isOwner = wsRole === "owner";
		const where: Prisma.SystemFeedbackWhereInput = isOwner
			? { ownerReadAt: null }
			: {
					authorId: userId,
					authorNotifiedAt: { not: null },
					authorReadAt: null,
				};
		const [count, rows] = await Promise.all([
			this.db.systemFeedback.count({ where }),
			this.db.systemFeedback.findMany({
				where,
				take: 8,
				orderBy: isOwner
					? [{ ownerNotifiedAt: "desc" }, { id: "desc" }]
					: [{ authorNotifiedAt: "desc" }, { id: "desc" }],
				select: {
					id: true,
					title: true,
					status: true,
					updatedAt: true,
					author: { select: userSelect },
				},
			}),
		]);
		return {
			isOwner,
			count,
			items: rows.map((row) => ({
				id: row.id,
				title: row.title,
				status: row.status,
				authorName: row.author.name,
				updatedAt: row.updatedAt.toISOString(),
				kind: isOwner
					? ("new_feedback" as const)
					: ("feedback_updated" as const),
			})),
		};
	}

	async list(userId: string, input: z.infer<typeof feedbackListInput>) {
		const wsRole = await this.role(userId);
		const isOwner = wsRole === "owner";
		if (input.scope === "all" && !isOwner)
			throw new ForbiddenException("只有系统管理员可以查看全部反馈");
		const where: Prisma.SystemFeedbackWhereInput = {
			...(input.scope === "all" ? {} : { authorId: userId }),
			...(input.status ? { status: input.status } : {}),
		};
		const skip = (input.page - 1) * input.pageSize;
		const [rows, total] = await Promise.all([
			this.db.systemFeedback.findMany({
				where,
				skip,
				take: input.pageSize,
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				include: {
					author: { select: userSelect },
					resolvedBy: { select: userSelect },
					attachments: {
						select: attachmentSelect,
						orderBy: [{ createdAt: "asc" }, { id: "asc" }],
					},
				},
			}),
			this.db.systemFeedback.count({ where }),
		]);
		return {
			isOwner,
			total,
			page: input.page,
			pageSize: input.pageSize,
			rows: rows.map((row) => ({
				id: row.id,
				version: row.version,
				title: row.title,
				description: row.description,
				pagePath: row.pagePath,
				status: row.status,
				adminReply: row.adminReply,
				author: row.author,
				resolvedBy: row.resolvedBy,
				resolvedAt: row.resolvedAt?.toISOString() ?? null,
				unread: isOwner
					? row.ownerReadAt === null
					: row.authorNotifiedAt !== null && row.authorReadAt === null,
				createdAt: row.createdAt.toISOString(),
				updatedAt: row.updatedAt.toISOString(),
				attachments: row.attachments.map((file) => ({
					...file,
					createdAt: file.createdAt.toISOString(),
				})),
			})),
		};
	}

	async detail(userId: string, id: string) {
		const wsRole = await this.role(userId);
		const isOwner = wsRole === "owner";
		const row = await this.db.systemFeedback.findUnique({
			where: { id },
			include: {
				author: { select: userSelect },
				resolvedBy: { select: userSelect },
				attachments: {
					select: attachmentSelect,
					orderBy: [{ createdAt: "asc" }, { id: "asc" }],
				},
			},
		});
		if (!row || (!isOwner && row.authorId !== userId))
			throw new NotFoundException("找不到该反馈记录");
		const now = new Date();
		const patch: Prisma.SystemFeedbackUpdateInput = {};
		if (isOwner && row.ownerReadAt === null) patch.ownerReadAt = now;
		if (row.authorId === userId && row.authorReadAt === null)
			patch.authorReadAt = now;
		if (Object.keys(patch).length > 0) {
			await this.db.systemFeedback.update({
				where: { id: row.id },
				data: patch,
			});
		}
		return {
			id: row.id,
			version: row.version,
			title: row.title,
			description: row.description,
			pagePath: row.pagePath,
			status: row.status,
			adminReply: row.adminReply,
			author: row.author,
			resolvedBy: row.resolvedBy,
			resolvedAt: row.resolvedAt?.toISOString() ?? null,
			isOwner,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
			attachments: row.attachments.map((file) => ({
				...file,
				createdAt: file.createdAt.toISOString(),
			})),
		};
	}

	async create(userId: string, input: z.infer<typeof feedbackCreateInput>) {
		const wsRole = await this.role(userId);
		const isOwner = wsRole === "owner";
		const now = new Date();
		const created = await this.db.systemFeedback.create({
			data: {
				title: input.title,
				description: input.description,
				pagePath: input.pagePath?.trim() || null,
				authorId: userId,
				ownerNotifiedAt: now,
				ownerReadAt: isOwner ? now : null,
				authorReadAt: now,
			},
			select: { id: true, version: true },
		});
		return created;
	}

	async update(userId: string, input: z.infer<typeof feedbackUpdateInput>) {
		const wsRole = await this.role(userId);
		if (wsRole !== "owner")
			throw new ForbiddenException("只有系统管理员可以处理反馈");
		const existing = await this.db.systemFeedback.findUnique({
			where: { id: input.id },
			select: { id: true, version: true, authorId: true, resolvedAt: true },
		});
		if (!existing) throw new NotFoundException("找不到该反馈记录");
		const now = new Date();
		const isClosing = input.status === "RESOLVED" || input.status === "CLOSED";
		const reply = input.adminReply?.trim() || null;
		const updated = await this.db.systemFeedback.updateMany({
			where: { id: input.id, version: input.version },
			data: {
				status: input.status,
				adminReply: reply,
				version: { increment: 1 },
				ownerReadAt: now,
				resolvedById: isClosing ? userId : null,
				resolvedAt: isClosing ? (existing.resolvedAt ?? now) : null,
				...(existing.authorId !== userId
					? { authorNotifiedAt: now, authorReadAt: null }
					: {}),
			},
		});
		if (updated.count === 0)
			throw new ConflictException("反馈状态已被更新，请刷新后重试");
		return this.detail(userId, input.id);
	}

	async markRead(userId: string, id: string) {
		const wsRole = await this.role(userId);
		const isOwner = wsRole === "owner";
		const row = await this.db.systemFeedback.findUnique({
			where: { id },
			select: { id: true, authorId: true },
		});
		if (!row || (!isOwner && row.authorId !== userId))
			throw new NotFoundException("找不到该反馈记录");
		const now = new Date();
		await this.db.systemFeedback.update({
			where: { id: row.id },
			data: {
				...(isOwner ? { ownerReadAt: now } : {}),
				...(row.authorId === userId ? { authorReadAt: now } : {}),
			},
		});
		return { ok: true };
	}

	async markAllRead(userId: string) {
		const wsRole = await this.role(userId);
		const now = new Date();
		if (wsRole === "owner") {
			await this.db.systemFeedback.updateMany({
				where: { ownerReadAt: null },
				data: { ownerReadAt: now },
			});
		} else {
			await this.db.systemFeedback.updateMany({
				where: {
					authorId: userId,
					authorNotifiedAt: { not: null },
					authorReadAt: null,
				},
				data: { authorReadAt: now },
			});
		}
		return { ok: true };
	}

	async authorizeAttachmentUpload(userId: string, feedbackId: string) {
		const wsRole = await this.role(userId);
		const row = await this.db.systemFeedback.findUnique({
			where: { id: feedbackId },
			select: {
				id: true,
				authorId: true,
				_count: { select: { attachments: true } },
			},
		});
		if (!row || (wsRole !== "owner" && row.authorId !== userId))
			throw new NotFoundException("找不到该反馈记录");
		if (row._count.attachments >= MAX_ATTACHMENTS)
			throw new BadRequestException(
				`每条反馈最多上传 ${MAX_ATTACHMENTS} 张截图`,
			);
	}

	async addAttachment(
		userId: string,
		feedbackId: string,
		stored: StoredAttachment,
	) {
		if (!ALLOWED_IMAGE_MIME.test(stored.mimeType))
			throw new BadRequestException("只支持 PNG、JPG、WEBP 或 GIF 格式图片");
		await this.authorizeAttachmentUpload(userId, feedbackId);
		const created = await this.db.systemFeedbackAttachment.create({
			data: {
				feedbackId,
				name: stored.name,
				mimeType: stored.mimeType,
				byteSize: stored.byteSize,
				sha256: stored.sha256,
				storageKey: stored.storageKey,
			},
			select: attachmentSelect,
		});
		return { ...created, createdAt: created.createdAt.toISOString() };
	}

	async attachment(userId: string, feedbackId: string, attachmentId: string) {
		const wsRole = await this.role(userId);
		const row = await this.db.systemFeedbackAttachment.findFirst({
			where: {
				id: attachmentId,
				feedbackId,
				...(wsRole === "owner" ? {} : { feedback: { authorId: userId } }),
			},
			select: {
				name: true,
				mimeType: true,
				storageKey: true,
				byteSize: true,
				sha256: true,
			},
		});
		if (!row) throw new NotFoundException("反馈截图不存在");
		return row;
	}
}
