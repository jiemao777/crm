import { ActivityType, type Db, type Prisma } from "@crm/db";
import { ordinaryActivityPoolBoundary } from "@crm/db/access-runtime";
import { customerActivityMailScope } from "@crm/db/customer-activity-mail";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import {
	readableMailActivities,
	readableMailMessages,
} from "@crm/db/mail-access";
import {
	mailDocumentAssetIds,
	mailDocumentText,
	remapMailAssets,
} from "@crm/db/mail-content";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	Logger,
	NotFoundException,
	Optional,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { CustomerSchedulesService } from "../companies/customer-schedules.service";
import { deterministicRequestId } from "../companies/schedule-request-id";
import {
	assertCompanyAccess,
	assertContactAccess,
	assertDealAccess,
	assertTaskAccess,
} from "../crm/access";
import { ActivityStampService } from "../crm/activity-stamp.service";
import { blankToNull } from "../crm/values";
import { InjectDatabase } from "../database/database.constants";
import type {
	ActivityCreateInput,
	MyTasksInput,
	TaskResult,
	TimelineFilter,
	TimelineInput,
} from "./activities.contracts";

const AUTHOR_SELECT = {
	id: true,
	name: true,
	email: true,
	image: true,
} as const;

const entryMessages = (
	userId?: string,
	scope?: Prisma.EmailMessageWhereInput | null,
): Prisma.EmailMessageWhereInput =>
	scope
		? { AND: [readableMailMessages(userId), scope] }
		: readableMailMessages(userId);

export const entrySelect = (
	userId?: string,
	scope?: Prisma.EmailMessageWhereInput | null,
) =>
	({
		id: true,
		type: true,
		subject: true,
		body: true,
		occurredAt: true,
		dueAt: true,
		completedAt: true,
		meta: true,
		createdAt: true,
		createdBy: { select: AUTHOR_SELECT },
		company: { select: { id: true, name: true } },
		contact: {
			select: { id: true, firstName: true, lastName: true, nickname: true },
		},
		deal: { select: { id: true, name: true } },

		emailThread: {
			select: {
				id: true,
				_count: {
					select: { messages: { where: entryMessages(userId, scope) } },
				},
				messages: {
					where: entryMessages(userId, scope),
					orderBy: [{ sentAt: "desc" as const }, { id: "desc" as const }],
					take: 1,
					select: { subject: true, snippet: true, sentAt: true },
				},
			},
		},
		calendarEvent: {
			select: {
				id: true,
				startsAt: true,
				endsAt: true,
				isAllDay: true,
				location: true,
				conferenceUrl: true,
				_count: { select: { attendees: true } },
			},
		},
	}) satisfies Prisma.ActivitySelect;

const NOTE_TYPES = [
	ActivityType.NOTE,
	ActivityType.CALL,
	ActivityType.EMAIL,
	ActivityType.MEETING,
];

@Injectable()
export class ActivitiesService {
	private readonly logger = new Logger(ActivitiesService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly stamp: ActivityStampService,
		@Optional() private readonly schedules?: CustomerSchedulesService,
	) {}

	async timeline(input: TimelineInput, userId?: string) {
		const scope = await this.mailScope(input);
		const where = {
			...this.anchor(input),
			AND: [
				ordinaryActivityPoolBoundary(),
				readableMailActivities(userId),
				...this.scopedThreads(userId, scope),
			],
		};
		Object.assign(where, filterClause(input.filter));

		const rows = await this.db.activity.findMany({
			where,
			take: input.limit + 1,
			...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
			orderBy: [
				{ occurredAt: { sort: "desc", nulls: "last" } },
				{ id: "desc" },
			],
			select: entrySelect(userId, scope),
		});

		const hasMore = rows.length > input.limit;
		const entries = hasMore ? rows.slice(0, input.limit) : rows;

		return {
			entries: entries.map(serializeEntry),
			nextCursor: hasMore ? (entries[entries.length - 1]?.id ?? null) : null,
		};
	}

	async timelineCounts(
		input: Pick<TimelineInput, "companyId" | "contactId" | "dealId">,
		userId?: string,
	) {
		const scope = await this.mailScope(input);
		const anchor = {
			...this.anchor(input),
			AND: [
				ordinaryActivityPoolBoundary(),
				readableMailActivities(userId),
				...this.scopedThreads(userId, scope),
			],
		};

		const [all, notes, upcoming, done, email, meetings] = await Promise.all([
			this.db.activity.count({ where: anchor }),
			this.db.activity.count({
				where: { ...anchor, ...filterClause("notes") },
			}),
			this.db.activity.count({
				where: { ...anchor, ...filterClause("upcoming") },
			}),
			this.db.activity.count({ where: { ...anchor, ...filterClause("done") } }),
			this.db.activity.count({
				where: { ...anchor, ...filterClause("email") },
			}),
			this.db.activity.count({
				where: { ...anchor, ...filterClause("meetings") },
			}),
		]);

		return { all, notes, upcoming, done, email, meetings };
	}

	async create(input: ActivityCreateInput, actingUserId: string) {
		const created = await this.db.$transaction((tx) =>
			this.createEntry(tx, input, actingUserId),
		);

		this.logger.log({
			message: "Activity logged",
			activityId: created.activity.id,
			type: created.activity.type,
		});

		const entry = serializeEntry(created.activity);
		if (
			!input.nextFollowUp ||
			input.type === ActivityType.TASK ||
			!created.companyId ||
			!this.schedules
		)
			return { ...entry, nextFollowUp: null };
		const schedules = this.schedules;
		const companyId = created.companyId;
		const requestId = deterministicRequestId(
			created.activity.id,
			"next-followup",
		);
		const startsAt = input.nextFollowUp.startsAt
			? new Date(input.nextFollowUp.startsAt)
			: new Date(`${input.nextFollowUp.date}T00:00:00.000Z`);
		const endsAt = input.nextFollowUp.endsAt
			? new Date(input.nextFollowUp.endsAt)
			: new Date(startsAt.getTime() + 86400000);
		const isAllDay = !input.nextFollowUp.startsAt;
		const scheduleInput = {
			requestId,
			companyId,
			title: "下次跟进",
			description:
				typeof created.activity.body === "string"
					? created.activity.body.slice(0, 20000)
					: null,
			startsAt: startsAt.toISOString(),
			endsAt: endsAt.toISOString(),
			isAllDay,
			timezone: input.nextFollowUp.timezone,
			participantIds: [actingUserId],
		};
		try {
			const schedule = await schedules.create(actingUserId, scheduleInput);
			return {
				...entry,
				nextFollowUp: { created: true, id: schedule.id, requestId },
			};
		} catch (error) {
			this.logger.warn({
				message: "Next follow-up schedule was not created",
				activityId: created.activity.id,
				reason: error instanceof Error ? error.message : String(error),
			});
			return {
				...entry,
				nextFollowUp: {
					created: false,
					requestId,
					reason: error instanceof Error ? error.message : String(error),
					input: scheduleInput,
				},
			};
		}
	}

	private async createEntry(
		tx: Prisma.TransactionClient,
		input: ActivityCreateInput,
		actingUserId: string,
	) {
		const [deal, contact, company] = await Promise.all([
			input.dealId
				? tx.deal.findUnique({
						where: { id: input.dealId },
						select: { id: true, companyId: true, ownerId: true },
					})
				: null,
			input.contactId
				? tx.contact.findUnique({
						where: { id: input.contactId },
						select: { id: true, companyId: true, ownerId: true },
					})
				: null,
			input.companyId
				? tx.company.findUnique({
						where: { id: input.companyId },
						select: { id: true, ownerId: true },
					})
				: null,
		]);

		if (input.dealId) {
			await assertDealAccess(tx as Db, actingUserId, input.dealId);
			if (!deal)
				throw new NotFoundException(`No deal with id ${input.dealId}.`);
		}
		if (input.contactId) {
			await assertContactAccess(tx as Db, actingUserId, input.contactId);
			if (!contact) {
				throw new NotFoundException(`No contact with id ${input.contactId}.`);
			}
		}
		if (input.companyId) {
			await assertCompanyAccess(tx as Db, actingUserId, input.companyId);
			if (!company) {
				throw new NotFoundException(`No company with id ${input.companyId}.`);
			}
		}

		const companyIds = [
			input.companyId ?? null,
			contact?.companyId ?? null,
			deal?.companyId ?? null,
		].filter((id): id is string => id !== null);
		if (new Set(companyIds).size > 1) {
			throw new BadRequestException(
				"An activity's company, contact and inquiry must belong together.",
			);
		}
		const associatedCompanyId = input.companyId ?? deal?.companyId ?? null;
		if (
			input.contactId &&
			associatedCompanyId &&
			contact?.companyId !== associatedCompanyId
		) {
			throw new BadRequestException(
				"That contact does not belong to the selected company.",
			);
		}

		const companyId = companyIds[0] ?? null;

		if (
			!(await customerTaskIsActive(
				tx,
				{ companyId, contactId: input.contactId, dealId: input.dealId },
				true,
			))
		)
			throw new ConflictException("客户已进入回收箱，请先恢复后再新增跟进记录");

		const attachments = input.attachments ?? [];
		const hasDocument = Boolean(input.document);
		if ((hasDocument || attachments.length) && !companyId)
			throw new BadRequestException("跟进附件必须关联客户");
		const attachmentRows =
			attachments.length && companyId
				? await tx.customerDocument.findMany({
						where: {
							id: {
								in: attachments.map((attachment) => attachment.documentId),
							},
							companyId,
							status: "READY",
							deletedAt: null,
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
			attachments.some(
				(attachment) =>
					!attachmentRows.some(
						(document) => document.id === attachment.documentId,
					),
			)
		)
			throw new NotFoundException("附件不存在或不属于该客户");
		if (
			attachments.some(
				(attachment) =>
					attachment.inline &&
					!attachmentRows.some(
						(document) =>
							document.id === attachment.documentId &&
							["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
								document.contentType,
							),
					),
			)
		)
			throw new ConflictException("跟进图片格式不支持");
		const documentText = input.document
			? mailDocumentText(input.document).trim()
			: "";
		if (
			input.document &&
			input.body?.trim() &&
			documentText !== input.body.trim()
		)
			throw new ConflictException("跟进正文与富文本不一致");
		const documentAssets = input.document
			? mailDocumentAssetIds(input.document)
			: [];
		if (
			documentAssets.some(
				(assetId) =>
					!attachments.some(
						(attachment) =>
							(attachment.assetId ?? attachment.documentId) === assetId &&
							attachment.inline,
					),
			)
		)
			throw new ConflictException("跟进图片尚未上传");
		const document = input.document
			? remapMailAssets(
					input.document,
					new Map(
						attachments.map((attachment) => [
							attachment.assetId ?? attachment.documentId,
							attachment.documentId,
						]),
					),
				)
			: null;
		const emailIds = input.emailMessageIds ?? [];
		const relatedEmails = emailIds.length
			? await tx.emailMessage.findMany({
					where: {
						AND: [
							readableMailMessages(actingUserId),
							{ id: { in: emailIds } },
							companyId
								? { thread: { is: { companyId } } }
								: { id: { in: [] } },
						],
					},
					select: {
						id: true,
						subject: true,
						snippet: true,
						sentAt: true,
						direction: true,
						threadId: true,
					},
				})
			: [];
		if (relatedEmails.length !== emailIds.length)
			throw new BadRequestException("关联邮件不存在或没有读取权限");
		const relatedEmailSnapshot = emailIds.map((id) => {
			const row = relatedEmails.find((email) => email.id === id);
			return {
				id,
				subject: row?.subject ?? "",
				snippet: row?.snippet ?? "",
				sentAt: row?.sentAt?.toISOString() ?? null,
				direction: row?.direction ?? null,
				threadId: row?.threadId ?? null,
			};
		});
		const meta =
			document || relatedEmailSnapshot.length
				? {
						...(document
							? {
									kind: "CUSTOMER_FOLLOWUP",
									document,
									attachments: attachmentRows,
								}
							: {}),
						...(relatedEmailSnapshot.length
							? { relatedEmails: relatedEmailSnapshot }
							: {}),
					}
				: undefined;

		const isTask = input.type === ActivityType.TASK;

		const activity = await tx.activity.create({
			data: {
				type: input.type,
				subject: blankToNull(input.subject ?? ""),
				body: document ? documentText : blankToNull(input.body ?? ""),
				occurredAt: new Date(),
				dueAt: isTask ? parseDate(input.dueAt) : null,
				companyId,
				contactId: input.contactId ?? null,
				dealId: input.dealId ?? null,
				createdById: actingUserId,
				meta,
			},
			select: entrySelect(actingUserId),
		});

		await this.stamp.touch(
			{ companyId, contactId: input.contactId, dealId: input.dealId },
			activity.createdAt,
			tx,
		);
		const mentioned = (input.mentionUserIds ?? []).filter(
			(userId) => userId !== actingUserId,
		);
		if (mentioned.length) {
			const members = await tx.member.count({
				where: {
					organizationId: WORKSPACE_ID,
					userId: { in: mentioned },
					user: { disabledAt: null },
				},
			});
			if (members !== mentioned.length)
				throw new BadRequestException("被提及的成员不存在或已停用");
			await tx.customerFollowUpMention.createMany({
				data: mentioned.map((userId) => ({
					activityId: activity.id,
					userId,
					actorId: actingUserId,
				})),
				skipDuplicates: true,
			});
		}
		return { activity, companyId: companyId ?? null };
	}

	async reschedule(id: string, dueAt: Date, actingUserId: string) {
		return this.db.$transaction(async (tx) => {
			await assertTaskAccess(tx as Db, actingUserId, id);
			const task = await tx.activity.findFirst({
				where: {
					id,
					type: "TASK",
					completedAt: null,
					AND: [ordinaryActivityPoolBoundary()],
				},
				select: { companyId: true, contactId: true, dealId: true },
			});
			if (!task || !(await customerTaskIsActive(tx, task, true)))
				throw new ConflictException("任务已完成或已不可修改");
			const updated = await tx.activity.updateMany({
				where: {
					id,
					type: "TASK",
					completedAt: null,
					AND: [ordinaryActivityPoolBoundary()],
				},
				data: { dueAt },
			});
			if (!updated.count) throw new ConflictException("任务已发生变化，请刷新");
			return { id, dueAt: dueAt.toISOString() };
		});
	}

	async complete(
		id: string,
		completed: boolean,
		actingUserId: string,
		result?: TaskResult,
	) {
		if (result && !completed)
			throw new BadRequestException("重新打开任务时不能提交跟进结果");
		if (result?.note || result?.followUpDueAt)
			await new AccessService(this.db).assert(
				actingUserId,
				"followup",
				"create",
			);
		return this.db.$transaction(async (tx) => {
			await assertTaskAccess(tx as Db, actingUserId, id);
			const activity = await tx.activity.findUnique({
				where: { id, AND: [ordinaryActivityPoolBoundary()] },
				select: {
					type: true,
					subject: true,
					companyId: true,
					contactId: true,
					dealId: true,
				},
			});

			if (!activity) {
				throw new NotFoundException(`No activity with id ${id}.`);
			}

			if (!(await customerTaskIsActive(tx, activity, true)))
				throw new ConflictException("客户已进入回收箱，请先恢复后再修改待办");

			if (activity.type !== ActivityType.TASK) {
				throw new BadRequestException("Only tasks can be completed.");
			}

			if (result) {
				const claimed = await tx.activity.updateMany({
					where: {
						id,
						completedAt: null,
						AND: [ordinaryActivityPoolBoundary()],
					},
					data: { completedAt: new Date() },
				});
				if (claimed.count) {
					const links = {
						companyId: activity.companyId ?? undefined,
						contactId: activity.contactId ?? undefined,
						dealId: activity.dealId ?? undefined,
					};
					if (
						(result.note || result.followUpDueAt) &&
						!Object.values(links).some(Boolean)
					)
						throw new BadRequestException("此任务没有关联客户、联系人或商机");
					if (result.note)
						await this.createEntry(
							tx,
							{ type: "NOTE", body: result.note, ...links },
							actingUserId,
						);
					if (result.followUpDueAt)
						await this.createEntry(
							tx,
							{
								type: "TASK",
								subject: activity.subject || "客户跟进",
								dueAt: result.followUpDueAt,
								...links,
							},
							actingUserId,
						);
				}
				return serializeEntry(
					await tx.activity.findUniqueOrThrow({
						where: { id },
						select: entrySelect(actingUserId),
					}),
				);
			}
			const updated = await tx.activity.update({
				where: { id, AND: [ordinaryActivityPoolBoundary()] },
				data: { completedAt: completed ? new Date() : null },
				select: entrySelect(actingUserId),
			});

			return serializeEntry(updated);
		});
	}

	async myTasks(input: MyTasksInput, actingUserId: string) {
		const now = new Date();
		const where: Prisma.ActivityWhereInput = {
			type: ActivityType.TASK,
			AND: [ordinaryActivityPoolBoundary()],
			completedAt: null,
			createdById: actingUserId,
		};

		if (input.window === "overdue") where.dueAt = { lt: now };
		if (input.window === "upcoming") where.dueAt = { gte: now };

		const tasks = await this.db.activity.findMany({
			where,
			take: input.limit,
			orderBy: [
				{ dueAt: { sort: "asc", nulls: "last" } },
				{ createdAt: "desc" },
			],
			select: entrySelect(actingUserId),
		});

		return tasks.map(serializeEntry);
	}

	private mailScope(
		input: Pick<TimelineInput, "companyId" | "contactId" | "dealId">,
	) {
		if (input.dealId) return Promise.resolve(null);
		return customerActivityMailScope(this.db, input);
	}

	private scopedThreads(
		userId: string | undefined,
		scope: Prisma.EmailMessageWhereInput | null,
	): Prisma.ActivityWhereInput[] {
		if (!scope) return [];
		return [
			{ OR: [{ type: { not: ActivityType.EMAIL } }, { dealId: null }] },
			{
				OR: [
					{ emailThreadId: null },
					{
						emailThread: {
							messages: { some: entryMessages(userId, scope) },
						},
					},
				],
			},
		];
	}

	private anchor(
		input: Pick<TimelineInput, "companyId" | "contactId" | "dealId">,
	): Prisma.ActivityWhereInput {
		if (input.dealId) return { dealId: input.dealId };
		if (input.contactId)
			return {
				OR: [
					{ contactId: input.contactId },
					{ linkedContacts: { some: { contactId: input.contactId } } },
				],
			};
		if (input.companyId) return { companyId: input.companyId };
		throw new BadRequestException(
			"A timeline needs a company, a contact or a deal.",
		);
	}
}

function filterClause(filter: TimelineFilter): Prisma.ActivityWhereInput {
	switch (filter) {
		case "notes":
			return { type: { in: NOTE_TYPES } };
		case "upcoming":
			return { type: ActivityType.TASK, completedAt: null };
		case "done":
			return { type: ActivityType.TASK, completedAt: { not: null } };
		case "history":
			return { NOT: { type: ActivityType.TASK, completedAt: null } };
		case "email":
			return { type: ActivityType.EMAIL };
		case "meetings":
			return { type: ActivityType.MEETING };
		case "all":
			return {};
	}
}

type Entry = Prisma.ActivityGetPayload<{
	select: ReturnType<typeof entrySelect>;
}>;

export function serializeEntry(entry: Entry) {
	return {
		...entry,
		...(entry.emailThread
			? {
					subject: entry.emailThread.messages[0]?.subject ?? null,
					body: entry.emailThread.messages[0]?.snippet ?? null,
					meta: null,
				}
			: {}),
		occurredAt:
			(
				entry.emailThread?.messages[0]?.sentAt ?? entry.occurredAt
			)?.toISOString() ?? null,
		dueAt: entry.dueAt?.toISOString() ?? null,
		completedAt: entry.completedAt?.toISOString() ?? null,
		createdAt: entry.createdAt.toISOString(),
		meta: entry.emailThread
			? null
			: (entry.meta as Record<string, unknown> | null),

		emailThread: entry.emailThread
			? {
					id: entry.emailThread.id,
					messageCount: entry.emailThread._count.messages,
					lastMessageAt:
						entry.emailThread.messages[0]?.sentAt.toISOString() ?? "",
				}
			: null,

		calendarEvent: entry.calendarEvent
			? {
					id: entry.calendarEvent.id,
					startsAt: entry.calendarEvent.startsAt.toISOString(),
					endsAt: entry.calendarEvent.endsAt.toISOString(),
					isAllDay: entry.calendarEvent.isAllDay,
					location: entry.calendarEvent.location,
					conferenceUrl: entry.calendarEvent.conferenceUrl,
					attendeeCount: entry.calendarEvent._count.attendees,
				}
			: null,
	};
}

function parseDate(value: string | null | undefined): Date | null {
	if (value === null || value === undefined || value === "") return null;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		throw new BadRequestException(`"${value}" is not a date.`);
	}
	return date;
}
