import { createHash } from "node:crypto";
import { isWorkspaceAdmin } from "@crm/auth";
import { ActivityType, type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import {
	mailDocumentAssetIds,
	mailDocumentText,
	remapMailAssets,
} from "@crm/db/mail-content";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess, withAccess } from "../access/access-context";
import { assertContactAccess, requireWorkspaceRole } from "../crm/access";
import { ActivityStampService } from "../crm/activity-stamp.service";
import { InjectDatabase } from "../database/database.constants";
import {
	customerBulkFollowUpInput,
	customerFollowUpSnippetsInput,
} from "./customer-bulk-follow-up.contracts";
import { ordinaryCustomerDocument } from "./customer-document-order-archive";
import { CustomerSchedulesService } from "./customer-schedules.service";
import { deterministicRequestId } from "./schedule-request-id";

const AUDIT_ACTION = "customer_followup.bulk_create";

const scheduleRequestId = (requestId: string, companyId: string) =>
	deterministicRequestId(requestId, companyId);

@Injectable()
export class CustomerBulkFollowUpService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(ActivityStampService) private readonly stamp: ActivityStampService,
		@Inject(CustomerSchedulesService)
		private readonly schedules: CustomerSchedulesService,
	) {}

	async mentionRows(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const access = new AccessService(this.db);
		await access.assert(userId, "followup", "read");
		const mentions = await this.db.customerFollowUpMention.findMany({
			where: { userId, readAt: null },
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			take: 100,
		});
		const activities = await this.db.activity.findMany({
			where: {
				id: { in: mentions.map((mention) => mention.activityId) },
				AND: [await access.scope(userId, "followup", "read")],
				company: {
					is: {
						poolState: "PRIVATE",
						recycleEntry: null,
						AND: [await access.scope(userId, "company", "read")],
					},
				},
			},
			select: {
				id: true,
				body: true,
				companyId: true,
				company: { select: { name: true } },
				createdBy: { select: { name: true } },
			},
		});
		return mentions.flatMap((mention) => {
			const activity = activities.find(
				(entry) => entry.id === mention.activityId,
			);
			return activity
				? [
						{
							id: mention.id,
							activityId: activity.id,
							body: activity.body,
							companyId: activity.companyId,
							companyName: activity.company?.name ?? "",
							actorName: activity.createdBy.name,
							createdAt: mention.createdAt.toISOString(),
						},
					]
				: [];
		});
	}
	async markMentionRead(userId: string, id: string) {
		const visible = await this.mentionRows(userId);
		if (!visible.some((mention) => mention.id === id))
			throw new NotFoundException("提醒不存在或已不可读取");
		return this.db.customerFollowUpMention.updateMany({
			where: { id, userId, readAt: null },
			data: { readAt: new Date() },
		});
	}
	async snippets(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "followup", "create");
		const saved = await this.db.accessAudit.findFirst({
			where: { actorId: userId, action: "customer_followup.snippets" },
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			select: { after: true },
		});
		const parsed = customerFollowUpSnippetsInput.safeParse(saved?.after);
		return parsed.success ? parsed.data.snippets : [];
	}
	async saveSnippets(
		userId: string,
		raw: z.input<typeof customerFollowUpSnippetsInput>,
	) {
		await this.snippets(userId);
		const input = customerFollowUpSnippetsInput.parse(raw);
		await this.db.accessAudit.create({
			data: {
				actorId: userId,
				action: "customer_followup.snippets",
				targetId: userId,
				after: input,
			},
		});
		return input.snippets;
	}

	async create(userId: string, raw: z.input<typeof customerBulkFollowUpInput>) {
		const input = customerBulkFollowUpInput.parse(raw);
		const companyIds = [...input.companyIds].sort();
		const inputHash = createHash("sha256")
			.update(
				JSON.stringify({
					companyIds,
					body: input.body,
					document: input.document ?? null,
					attachments: input.attachments,
					mentionedUserIds: input.mentionedUserIds,
					nextFollowUp: input.nextFollowUp,
				}),
			)
			.digest("hex");
		let written: { companyIds: string[]; activityCount: number };
		try {
			written = await this.db.$transaction(
				async (tx) => {
					const role = await requireWorkspaceRole(tx as Db, userId);
					const access = new AccessService(tx as Db);
					await access.assert(userId, "followup", "create");
					await access.assert(userId, "company", "read");
					await access.assert(userId, "company", "bulk_followup");
					const previous = await tx.accessAudit.findFirst({
						where: {
							actorId: userId,
							action: AUDIT_ACTION,
							targetId: input.requestId,
						},
						select: { after: true },
					});
					for (const companyId of companyIds)
						if (!(await customerTaskIsActive(tx, { companyId }, true)))
							throw new NotFoundException("客户不存在或已进入回收箱");
					const context = currentAccess();
					const rows = await tx.company.findMany({
						where: {
							AND: [
								{ id: { in: companyIds }, poolState: "PRIVATE" },
								await access.scope(userId, "company", "read"),
								await access.scope(userId, "company", "bulk_followup"),
								...(context?.writeScopes?.Company
									? [context.writeScopes.Company]
									: []),
								...(!context && !isWorkspaceAdmin(role)
									? [{ ownerId: userId }]
									: []),
							],
						},
						select: {
							id: true,
							primaryContactId: true,
						},
					});
					if (rows.length !== companyIds.length)
						throw new NotFoundException("所选客户不存在或没有批量写跟进权限");
					if (previous) {
						const after = previous.after as {
							inputHash?: string;
							companyIds?: string[];
							activityCount?: number;
						} | null;
						if (after?.inputHash !== inputHash)
							throw new ConflictException("重复请求的跟进内容不同");
						return {
							companyIds: after.companyIds ?? companyIds,
							activityCount: after.activityCount ?? 0,
						};
					}
					if (
						input.document &&
						mailDocumentText(input.document).trim() !== input.body
					)
						throw new ConflictException("跟进正文与富文本不一致");
					if (input.mentionedUserIds.length) {
						const members = await tx.user.findMany({
							where: {
								id: { in: input.mentionedUserIds },
								disabledAt: null,
								members: { some: { organizationId: WORKSPACE_ID } },
							},
							select: { id: true },
						});
						if (members.length !== input.mentionedUserIds.length)
							throw new NotFoundException("提醒成员不存在或已停用");
						for (const member of members) {
							const scope = await access.scope(member.id, "company", "read");
							const visible = await withAccess(
								{ userId: member.id, grants: [], scopes: { Company: scope } },
								() =>
									tx.company.count({
										where: { id: { in: companyIds }, AND: [scope] },
									}),
							);
							if (visible !== companyIds.length)
								throw new NotFoundException("提醒成员不能读取全部所选客户");
						}
					}
					const attachments = input.attachments.length
						? await tx.customerDocument.findMany({
								where: {
									id: {
										in: input.attachments.map(
											(attachment) => attachment.documentId,
										),
									},
									companyId: { in: companyIds },
									status: "READY",
									deletedAt: null,
									AND: [ordinaryCustomerDocument],
								},
								select: {
									id: true,
									companyId: true,
									name: true,
									contentType: true,
								},
							})
						: [];
					if (
						input.attachments.some(
							(attachment) =>
								!attachments.some(
									(document) =>
										document.id === attachment.documentId &&
										document.companyId === attachment.companyId,
								),
						)
					)
						throw new NotFoundException("附件不存在或不属于所选客户");
					if (
						input.attachments.some(
							(attachment) =>
								attachment.inline &&
								!attachments.some(
									(document) =>
										document.id === attachment.documentId &&
										[
											"image/png",
											"image/jpeg",
											"image/webp",
											"image/gif",
										].includes(document.contentType),
								),
						)
					)
						throw new ConflictException("跟进图片格式不支持");
					const assets = input.document
						? mailDocumentAssetIds(input.document)
						: [];
					if (
						companyIds.some((companyId) =>
							assets.some(
								(assetId) =>
									!input.attachments.some(
										(attachment) =>
											attachment.companyId === companyId &&
											(attachment.assetId ?? attachment.documentId) ===
												assetId &&
											attachment.inline,
									),
							),
						)
					)
						throw new ConflictException("跟进图片尚未上传");
					if (input.contacts.length) {
						const contacts = await tx.contact.findMany({
							where: {
								id: { in: input.contacts.map((entry) => entry.contactId) },
								companyId: { in: companyIds },
							},
							select: { id: true, companyId: true },
						});
						const valid = input.contacts.every((entry) =>
							contacts.some(
								(contact) =>
									contact.id === entry.contactId &&
									contact.companyId === entry.companyId,
							),
						);
						if (!valid) throw new NotFoundException("跟进联系人不属于所选客户");
						for (const entry of input.contacts) {
							await assertContactAccess(tx as Db, userId, entry.contactId);
						}
					}
					const at = new Date();
					const contacts = new Map(
						rows.map((row) => [row.id, row.primaryContactId]),
					);
					for (const entry of input.contacts)
						contacts.set(entry.companyId, entry.contactId);
					const created = await tx.activity.createManyAndReturn({
						data: companyIds.map((companyId) => ({
							type: ActivityType.NOTE,
							body: input.body,
							meta: {
								kind: "CUSTOMER_FOLLOWUP",
								document: input.document
									? remapMailAssets(
											input.document,
											new Map(
												input.attachments
													.filter(
														(attachment) => attachment.companyId === companyId,
													)
													.map((attachment) => [
														attachment.assetId ?? attachment.documentId,
														attachment.documentId,
													]),
											),
										)
									: null,
								attachments: attachments.filter(
									(attachment) => attachment.companyId === companyId,
								),
								mentionedUserIds: input.mentionedUserIds,
							},
							occurredAt: at,
							companyId,
							contactId: contacts.get(companyId) ?? null,
							createdById: userId,
						})),
					});
					if (input.mentionedUserIds.length)
						await tx.customerFollowUpMention.createMany({
							data: created.flatMap((activity) =>
								input.mentionedUserIds.map((userId) => ({
									activityId: activity.id,
									userId,
									actorId: activity.createdById,
									createdAt: at,
								})),
							),
						});
					for (const companyId of companyIds)
						await this.stamp.touch(
							{ companyId, contactId: contacts.get(companyId) ?? undefined },
							at,
							tx,
						);
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: AUDIT_ACTION,
							targetId: input.requestId,
							after: {
								inputHash,
								companyIds,
								activityCount: created.length,
								nextFollowUp: input.nextFollowUp,
							},
						},
					});
					return { companyIds, activityCount: created.length };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2034"].includes(error.code)
			)
				throw new ConflictException("客户已变化，请重试");
			throw error;
		}
		let scheduleCount = 0;
		if (input.nextFollowUp) {
			const start = input.nextFollowUp.startsAt
				? new Date(input.nextFollowUp.startsAt)
				: new Date(`${input.nextFollowUp.date}T00:00:00.000Z`);
			const end = input.nextFollowUp.endsAt
				? new Date(input.nextFollowUp.endsAt)
				: new Date(start.getTime() + 86400000);
			for (const companyId of written.companyIds) {
				await this.schedules.create(userId, {
					requestId: scheduleRequestId(input.requestId, companyId),
					companyId,
					title: "下次跟进",
					description: input.body,
					startsAt: start.toISOString(),
					endsAt: end.toISOString(),
					isAllDay: !input.nextFollowUp.startsAt,
					timezone: input.nextFollowUp.timezone,
					participantIds: [userId],
				});
				scheduleCount++;
			}
		}
		return { activityCount: written.activityCount, scheduleCount };
	}
}
