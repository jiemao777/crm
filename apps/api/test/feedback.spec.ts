import { describe, expect, test } from "bun:test";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import {
	feedbackCreateInput,
	feedbackListInput,
} from "../src/feedback/feedback.contracts";
import { FeedbackService } from "../src/feedback/feedback.service";

function makeService(roles: Record<string, string>) {
	const rows = new Map<
		string,
		{
			id: string;
			version: number;
			title: string;
			description: string;
			pagePath: string | null;
			status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
			authorId: string;
			adminReply: string | null;
			resolvedById: string | null;
			resolvedAt: Date | null;
			ownerReadAt: Date | null;
			authorReadAt: Date | null;
			ownerNotifiedAt: Date;
			authorNotifiedAt: Date | null;
			createdAt: Date;
			updatedAt: Date;
		}
	>();
	let seq = 0;
	const db = {
		member: {
			findUnique: async ({
				where,
			}: {
				where: { organizationId_userId: { userId: string } };
			}) => {
				const role = roles[where.organizationId_userId.userId];
				return role ? { role } : null;
			},
		},
		user: {
			findUnique: async ({ where }: { where: { id: string } }) =>
				roles[where.id] ? { id: where.id, disabledAt: null } : null,
		},
		systemFeedback: {
			create: async ({ data }: { data: Record<string, unknown> }) => {
				seq += 1;
				const id = `fb-${seq}`;
				const now = new Date();
				const row = {
					id,
					version: 1,
					title: String(data.title),
					description: String(data.description),
					pagePath: (data.pagePath as string | null) ?? null,
					status: "OPEN" as const,
					authorId: String(data.authorId),
					adminReply: null,
					resolvedById: null,
					resolvedAt: null,
					ownerReadAt: (data.ownerReadAt as Date | null) ?? null,
					authorReadAt: (data.authorReadAt as Date | null) ?? null,
					ownerNotifiedAt: (data.ownerNotifiedAt as Date) ?? now,
					authorNotifiedAt: null,
					createdAt: now,
					updatedAt: now,
				};
				rows.set(id, row);
				return { id: row.id, version: row.version };
			},
			findUnique: async ({ where }: { where: { id: string } }) => {
				const row = rows.get(where.id);
				if (!row) return null;
				return {
					...row,
					author: { id: row.authorId, name: row.authorId },
					resolvedBy: row.resolvedById
						? { id: row.resolvedById, name: row.resolvedById }
						: null,
					attachments: [],
					_count: { attachments: 0 },
				};
			},
			count: async ({ where }: { where: Record<string, unknown> }) => {
				let n = 0;
				for (const row of rows.values()) {
					if (where.ownerReadAt === null && row.ownerReadAt !== null) continue;
					if (where.authorId && row.authorId !== where.authorId) continue;
					if (where.authorReadAt === null && row.authorReadAt !== null)
						continue;
					if (
						where.authorNotifiedAt &&
						(where.authorNotifiedAt as { not?: null }).not === null &&
						row.authorNotifiedAt === null
					)
						continue;
					n += 1;
				}
				return n;
			},
			findMany: async ({ where }: { where: Record<string, unknown> }) => {
				const out = [];
				for (const row of rows.values()) {
					if (where.ownerReadAt === null && row.ownerReadAt !== null) continue;
					if (where.authorId && row.authorId !== where.authorId) continue;
					if (where.authorReadAt === null && row.authorReadAt !== null)
						continue;
					if (
						where.authorNotifiedAt &&
						(where.authorNotifiedAt as { not?: null }).not === null &&
						row.authorNotifiedAt === null
					)
						continue;
					out.push({
						...row,
						author: { id: row.authorId, name: row.authorId },
						resolvedBy: row.resolvedById
							? { id: row.resolvedById, name: row.resolvedById }
							: null,
						attachments: [],
					});
				}
				return out;
			},
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: Record<string, unknown>;
			}) => {
				const row = rows.get(where.id);
				if (row) Object.assign(row, data);
				return row;
			},
			updateMany: async ({
				where,
				data,
			}: {
				where: { id?: string; version?: number };
				data: Record<string, unknown>;
			}) => {
				const row = where.id ? rows.get(where.id) : undefined;
				if (
					!row ||
					(where.version !== undefined && row.version !== where.version)
				)
					return { count: 0 };
				Object.assign(row, data, { version: row.version + 1 });
				return { count: 1 };
			},
		},
	};
	return new FeedbackService(db as never);
}

describe("系统问题反馈", () => {
	test("老板或普通成员提交反馈后仅 Peter(owner) 收到未读通知，处理后通知提交人", async () => {
		const service = makeService({
			peter: "owner",
			boss: "admin",
			anna: "member",
		});

		const created = await service.create(
			"boss",
			feedbackCreateInput.parse({
				title: "请款单筛选异常",
				description: "点击孚盟历史无显示",
				pagePath: "/pangoo/payment-requests",
			}),
		);

		const peterUnread = await service.unreadSummary("peter");
		expect(peterUnread.isOwner).toBe(true);
		expect(peterUnread.count).toBe(1);
		expect(peterUnread.items[0]?.id).toBe(created.id);

		const bossUnreadBefore = await service.unreadSummary("boss");
		expect(bossUnreadBefore.isOwner).toBe(false);
		expect(bossUnreadBefore.count).toBe(0);

		await expect(
			service.list("boss", feedbackListInput.parse({ scope: "all" })),
		).rejects.toBeInstanceOf(ForbiddenException);

		await expect(service.detail("anna", created.id)).rejects.toBeInstanceOf(
			NotFoundException,
		);

		await expect(
			service.update("boss", {
				id: created.id,
				version: 1,
				status: "RESOLVED",
				adminReply: "越权尝试",
			}),
		).rejects.toBeInstanceOf(ForbiddenException);

		const updated = await service.update("peter", {
			id: created.id,
			version: 1,
			status: "RESOLVED",
			adminReply: "已修复请款单历史范围过滤",
		});
		expect(updated.status).toBe("RESOLVED");
		expect(updated.adminReply).toBe("已修复请款单历史范围过滤");

		const peterUnreadAfter = await service.unreadSummary("peter");
		expect(peterUnreadAfter.count).toBe(0);

		const bossUnreadAfter = await service.unreadSummary("boss");
		expect(bossUnreadAfter.count).toBe(1);
		expect(bossUnreadAfter.items[0]?.kind).toBe("feedback_updated");

		await service.detail("boss", created.id);
		const bossUnreadAfterRead = await service.unreadSummary("boss");
		expect(bossUnreadAfterRead.count).toBe(0);

		await expect(
			service.update("peter", {
				id: created.id,
				version: 1,
				status: "CLOSED",
				adminReply: "旧版本冲突",
			}),
		).rejects.toBeInstanceOf(ConflictException);
	});

	test("截图附件仅允许图片格式", async () => {
		const service = makeService({ peter: "owner", anna: "member" });
		const created = await service.create("anna", {
			title: "测试附件",
			description: "描述",
		});
		await expect(
			service.addAttachment("anna", created.id, {
				name: "bad.exe",
				mimeType: "application/octet-stream",
				byteSize: 100,
				sha256: "abc",
				storageKey: "k",
			}),
		).rejects.toBeInstanceOf(BadRequestException);
	});
});
