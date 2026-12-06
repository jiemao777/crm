import { createHash, randomUUID } from "node:crypto";
import { isWorkspaceAdmin, isWorkspaceRole } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import {
	mailboxAccountCopies,
	ownMailMessages,
	readableMailMessages,
} from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	mailAggregateReadScopes,
	mailAssigneePredicate,
	mailMessagePredicate,
	mailWorkPredicate,
} from "../mail/mail-aggregate-where";
import {
	personalMailWhere,
	personalProjection,
} from "../mail/mail-personal-state";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import {
	lockMailWork,
	reconcileThreadMailWorkReceipts,
} from "./mail-work-events";
import {
	newestCustomerMessageFirst,
	replyQueueMessages,
	visibleLastReplies,
} from "./reply-queue";

export const workIdInput = z.object({ threadId: z.string().min(1) });
export const workListInput = z.object({
	focus: z.enum(["all", "reply", "due"]).default("all"),
	view: z.enum(["mine", "waiting", "snoozed", "done"]).default("mine"),
	team: z.boolean().default(false),
	cursor: z.string().optional(),
});
export const workChangeInput = workIdInput.extend({
	expectedVersion: z.number().int().min(0).nullable(),
	ownerId: z.string().min(1).optional(),
	status: z.enum(["NEEDS_REPLY", "WAITING", "DONE"]),
	snoozedUntil: z.string().datetime().nullable().optional(),
	followUpAt: z.string().datetime().nullable().optional(),
});
export const pendingListInput = z.object({
	view: z.enum(["needs", "scheduled", "done"]).default("needs"),
	customersOnly: z.boolean().default(false),
	page: z.number().int().min(1).max(100000).default(1),
	search: z.string().trim().max(200).default(""),
	mailboxAccountId: z.string().min(1).optional(),
});
export const pendingChangeInput = z
	.object({
		items: z
			.array(workChangeInput.pick({ threadId: true, expectedVersion: true }))
			.min(1)
			.max(50000),
		action: z.enum(["done", "schedule"]),
		at: z.string().datetime().optional(),
	})
	.refine(
		(input) =>
			input.action === "schedule" ||
			input.items.every((item) => item.expectedVersion !== null),
		{
			message: "Completing pending mail requires an existing follow-up.",
		},
	);

const pendingChangeChunkSize = 100;
type WorkChange = z.infer<typeof workChangeInput>;

@Injectable()
export class MailWorkService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	async pendingList(
		input: z.infer<typeof pendingListInput>,
		userId: string,
		all = false,
	) {
		await requireWorkspaceRole(this.db, userId);
		const account = input.mailboxAccountId
			? await assertMailboxAccount(
					this.db,
					userId,
					input.mailboxAccountId,
					"read",
				)
			: null;
		const now = new Date();
		const messageScope: Prisma.EmailMessageWhereInput = {
			AND: [
				readableMailMessages(userId),
				personalMailWhere(userId, "active"),
				...(account
					? [
							mailboxAccountCopies(
								account.id,
								account.legacyDefault ? account : undefined,
							),
						]
					: []),
			],
		};
		const scheduled: Prisma.MailWorkWhereInput = {
			OR: [
				{ snoozedUntil: { gt: now } },
				{ snoozedUntil: null, followUpAt: { gt: now } },
			],
		};
		const states: Record<typeof input.view, Prisma.MailWorkWhereInput> = {
			needs: {
				status: { not: "DONE" },
				OR: [
					{ snoozedUntil: { lte: now } },
					{
						snoozedUntil: null,
						OR: [{ followUpAt: null }, { followUpAt: { lte: now } }],
					},
				],
			},
			scheduled: { status: { not: "DONE" }, ...scheduled },
			done: { status: "DONE" },
		};
		const base: Prisma.MailWorkWhereInput = {
			ownerId: userId,
			thread: { messages: { some: messageScope } },
		};
		const filters: Prisma.MailWorkWhereInput[] = [];
		if (input.customersOnly)
			filters.push({ thread: { companyId: { not: null } } });
		if (input.search)
			filters.push({
				thread: {
					messages: {
						some: {
							AND: [messageScope],
							OR: ["subject", "fromName", "fromEmail", "snippet"].map(
								(field) => ({
									[field]: { contains: input.search, mode: "insensitive" },
								}),
							),
						},
					},
				},
			});
		return this.db.$transaction(
			async (tx) => {
				const results = await tx.$queryRaw<
					{
						needs: number;
						scheduled: number;
						done: number;
						total: number;
					}[]
				>(Prisma.sql`
					SELECT
						(count(*) FILTER (WHERE ${mailWorkPredicate(states.needs)}))::int AS needs,
						(count(*) FILTER (WHERE ${mailWorkPredicate(states.scheduled)}))::int AS scheduled,
						(count(*) FILTER (WHERE ${mailWorkPredicate(states.done)}))::int AS done,
						(count(*) FILTER (WHERE ${mailWorkPredicate({
							AND: [states[input.view], ...filters],
						})}))::int AS total
					FROM "mailWork" w
					WHERE ${mailWorkPredicate({ AND: [base, ...mailAggregateReadScopes("MailWork")] })}
				`);
				const { total, ...counts } = results[0] ?? {
					total: 0,
					needs: 0,
					scheduled: 0,
					done: 0,
				};
				if (all && total > 50000)
					throw new BadRequestException(
						"匹配邮件超过 50000 封，请缩小筛选范围。",
					);
				const pages = Math.max(1, Math.ceil(total / 50));
				const page = Math.min(input.page, pages);
				const rows = await tx.mailWork.findMany({
					where: { AND: [base, states[input.view], ...filters] },
					orderBy: [{ updatedAt: "desc" }, { threadId: "desc" }],
					skip: all ? 0 : (page - 1) * 50,
					take: all ? 50000 : 50,
					include: {
						thread: {
							select: {
								company: { select: { id: true, name: true } },
								messages: {
									where: messageScope,
									orderBy: [{ sentAt: "desc" }, { id: "desc" }],
									take: 1,
									select: {
										id: true,
										attachments: {
											select: { id: true, filename: true, size: true },
											take: 5,
										},
										subject: true,
										snippet: true,
										fromName: true,
										fromEmail: true,
										sentAt: true,
										isRead: true,
										starred: true,
										personalStates: {
											where: { userId },
											select: { isRead: true, starred: true, pinned: true },
										},
									},
								},
							},
						},
					},
				});
				return {
					total,
					page,
					pages,
					counts,
					rows: rows.flatMap((row) => {
						const message = row.thread.messages[0];
						return message
							? [
									{
										...present(row),
										company: row.thread.company,
										message: personalProjection(message),
									},
								]
							: [];
					}),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}
	async changePending(
		input: z.infer<typeof pendingChangeInput>,
		userId: string,
	) {
		if (
			new Set(input.items.map((item) => item.threadId)).size !==
			input.items.length
		)
			throw new BadRequestException("Duplicate conversations.");
		if (
			input.action === "schedule" &&
			(!input.at || new Date(input.at) <= new Date())
		)
			throw new BadRequestException("Choose a future pending time.");
		const items = [...input.items].sort((a, b) =>
			a.threadId.localeCompare(b.threadId),
		);
		let changed = 0;
		while (changed < items.length) {
			const chunk = items.slice(changed, changed + pendingChangeChunkSize);
			try {
				await this.db.$transaction(
					async (tx) => {
						for (const item of chunk)
							await this.changeInTransaction(
								tx,
								{
									...item,
									status: input.action === "done" ? "DONE" : "SCHEDULE",
									snoozedUntil: input.at,
								},
								userId,
							);
					},
					{ timeout: 15000 },
				);
			} catch (error) {
				if (changed === 0) throw error;
				throw new BadRequestException(
					`${changed} of ${items.length} conversations were updated. Refresh before retrying the remaining conversations.`,
					{ cause: error },
				);
			}
			changed += chunk.length;
		}
		return { changed };
	}
	async summary(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const now = new Date();
		const base: Prisma.MailWorkWhereInput = {
			ownerId: userId,
			status: { not: "DONE" },
			thread: { messages: { some: readableMailMessages(userId) } },
			OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }],
		};
		const [needsReply, due, waiting] = await Promise.all([
			this.db.mailWork.count({
				where: {
					...base,
					status: "NEEDS_REPLY",
					thread: { messages: { some: replyQueueMessages(userId) } },
				},
			}),
			this.db.mailWork.count({
				where: { AND: [base, { followUpAt: { lte: now } }] },
			}),
			this.db.mailWork.count({ where: { AND: [base, { status: "WAITING" }] } }),
		]);
		return { needsReply, due, waiting };
	}
	async list(input: z.infer<typeof workListInput>, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const now = new Date();
		const replyMessages = replyQueueMessages(userId);
		const reply = input.focus === "reply";
		const active = {
			OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }],
		};
		const state: Prisma.MailWorkWhereInput =
			input.view === "mine"
				? {
						AND: [
							active,
							{
								OR: [
									{
										status: "NEEDS_REPLY",
										thread: { messages: { some: replyMessages } },
									},
									{ status: "WAITING", followUpAt: { lte: now } },
								],
							},
						],
					}
				: input.view === "waiting"
					? { status: "WAITING", ...active }
					: input.view === "snoozed"
						? { status: { not: "DONE" }, snoozedUntil: { gt: now } }
						: { status: "DONE" };
		const rows = await this.db.mailWork.findMany({
			where: {
				AND: [
					state,
					...(input.focus === "reply"
						? [{ status: "NEEDS_REPLY" as const }]
						: input.focus === "due"
							? [{ followUpAt: { lte: now } }]
							: []),
					{
						thread: {
							messages: {
								some: reply ? replyMessages : readableMailMessages(userId),
							},
						},
					},
				],
				...(!input.team ? { ownerId: userId } : {}),
			},
			orderBy: [{ updatedAt: "desc" }, { threadId: "desc" }],
			take: 51,
			...(input.cursor ? { cursor: { threadId: input.cursor }, skip: 1 } : {}),
			include: {
				owner: { select: { id: true, name: true } },
				thread: {
					select: {
						messages: {
							where: reply ? replyMessages : readableMailMessages(userId),
							orderBy: reply
								? newestCustomerMessageFirst
								: [{ sentAt: "desc" }, { id: "desc" }],
							take: 1,
							select: {
								id: true,
								subject: true,
								fromEmail: true,
								sentAt: true,
							},
						},
					},
				},
			},
		});
		const lastReplies = reply
			? await visibleLastReplies(this.db, userId, rows)
			: null;
		return {
			rows: rows.slice(0, 50).map((row) => {
				const message =
					lastReplies?.get(row.threadId) ?? row.thread.messages[0];
				return {
					...present(row),
					owner: row.owner,
					messageId: message?.id,
					subject: message?.subject ?? null,
					fromEmail: message?.fromEmail ?? null,
					due: !!row.followUpAt && row.followUpAt <= now,
				};
			}),
			nextCursor: rows.length > 50 ? rows[49]?.threadId : undefined,
		};
	}
	async detail(threadId: string, userId: string) {
		const role = await requireWorkspaceRole(this.db, userId);
		await this.readable(this.db, threadId, userId);
		await reconcileThreadMailWorkReceipts(this.db, threadId);
		const row = await this.db.mailWork.findUnique({
			where: { threadId },
			include: {
				owner: { select: { id: true, name: true } },
				events: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 30 },
			},
		});
		const own = await this.db.emailMessage.count({
			where: { threadId, ...ownMailMessages(userId) },
		});
		const canReclaim =
			!!row && !(await this.activeOwner(this.db, row.ownerId)) && !!own;
		return {
			work: row ? { ...present(row), owner: row.owner } : null,
			canReclaim,
			canEdit: row
				? row.ownerId === userId || isWorkspaceAdmin(role) || canReclaim
				: !!own || isWorkspaceAdmin(role),
			events:
				row?.events.map((event) => ({
					id: createHash("sha256").update(event.id).digest("hex"),
					kind: event.kind,
					createdAt: event.createdAt.toISOString(),
				})) ?? [],
		};
	}
	async assignees(threadId: string, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await this.readable(this.db, threadId, userId);
		return this.db.$queryRaw<{ id: string; name: string }[]>`
			WITH visible AS MATERIALIZED (
				SELECT m.id, m."threadId", m."syncedByUserId"
				FROM "emailMessage" m
				WHERE m."threadId" = ${threadId}
				  AND ${mailMessagePredicate({
						AND: [
							readableMailMessages(userId),
							...mailAggregateReadScopes("EmailMessage"),
						],
					})}
			)
			SELECT candidate."userId" AS id, u.name
			FROM "member" candidate
			JOIN "user" u ON u.id = candidate."userId"
			WHERE candidate."organizationId" = ${WORKSPACE_ID}
			  AND EXISTS (SELECT 1 FROM visible)
			  AND NOT EXISTS (
				SELECT 1 FROM visible m WHERE ${mailAssigneePredicate()} IS NOT TRUE
			  )
		`;
	}
	async change(input: z.infer<typeof workChangeInput>, userId: string) {
		return this.db.$transaction((tx) =>
			this.changeInTransaction(tx, input, userId),
		);
	}
	private async changeInTransaction(
		tx: Prisma.TransactionClient,
		input: Omit<WorkChange, "status"> & {
			status: WorkChange["status"] | "SCHEDULE";
		},
		userId: string,
	) {
		const role = await requireWorkspaceRole(tx, userId);
		await this.readable(tx, input.threadId, userId);
		await lockMailWork(tx, input.threadId);
		const row = await tx.mailWork.findUnique({
			where: { threadId: input.threadId },
		});
		const status =
			input.status === "SCHEDULE"
				? row?.status === "WAITING"
					? "WAITING"
					: "NEEDS_REPLY"
				: input.status;
		const ownerActive = !!row && (await this.activeOwner(tx, row.ownerId));
		const canReclaim =
			!!row &&
			!ownerActive &&
			!!(await tx.emailMessage.count({
				where: { threadId: input.threadId, ...ownMailMessages(userId) },
			}));
		if (row && row.ownerId !== userId && !isWorkspaceAdmin(role) && !canReclaim)
			throw new ForbiddenException(
				"Only the processing owner or an admin can change this follow-up.",
			);
		if (
			!row &&
			!isWorkspaceAdmin(role) &&
			!(await tx.emailMessage.count({
				where: { threadId: input.threadId, ...ownMailMessages(userId) },
			}))
		)
			throw new ForbiddenException(
				"Read-only mailbox access does not permit enrolling follow-ups.",
			);
		if ((row?.version ?? null) !== input.expectedVersion)
			throw new ConflictException(
				"The follow-up changed. Refresh before continuing.",
			);
		const ownerId =
			input.ownerId ?? (ownerActive ? row?.ownerId : null) ?? userId;
		await requireWorkspaceRole(tx, ownerId);
		if (
			await tx.emailMessage.count({
				where: {
					threadId: input.threadId,
					AND: [
						readableMailMessages(userId),
						{ NOT: readableMailMessages(ownerId) },
					],
				},
			})
		)
			throw new BadRequestException(
				"The selected owner needs read access to the conversation first.",
			);
		const now = new Date();
		const dates = {
			snoozedUntil:
				status === "DONE"
					? null
					: input.snoozedUntil === undefined
						? (row?.snoozedUntil ?? null)
						: input.snoozedUntil
							? new Date(input.snoozedUntil)
							: null,
			followUpAt:
				status === "DONE"
					? null
					: input.followUpAt === undefined
						? (row?.followUpAt ?? null)
						: input.followUpAt
							? new Date(input.followUpAt)
							: null,
		};
		if (
			[dates.snoozedUntil, dates.followUpAt].some(
				(at) => at && at.getTime() > now.getTime() + 5 * 366 * 86400000,
			)
		)
			throw new BadRequestException(
				"Follow-up dates must be within five years.",
			);
		const latest = await tx.emailMessage.findFirst({
			where: {
				threadId: input.threadId,
				direction: "INBOUND",
				autoResponse: false,
				...readableMailMessages(ownerId),
			},
			orderBy: [{ sentAt: "desc" }, { id: "desc" }],
			select: { id: true, sentAt: true, createdAt: true },
		});
		const data = {
			ownerId,
			status,
			waitingAttemptId: null,
			manualAt: now,
			...dates,
		};
		const updated = row
			? await tx.mailWork.update({
					where: { threadId: row.threadId },
					data: { ...data, version: { increment: 1 } },
				})
			: await tx.mailWork.create({
					data: {
						threadId: input.threadId,
						...data,
						lastInboundAt: latest
							? new Date(
									Math.min(latest.sentAt.getTime(), latest.createdAt.getTime()),
								)
							: null,
						lastInboundId: latest?.id,
					},
				});
		await tx.mailWorkEvent.create({
			data: {
				id: `manual:${randomUUID()}`,
				threadId: input.threadId,
				kind: row ? "MANUAL_UPDATE" : "MANUAL_ENROLLMENT",
				actorId: userId,
			},
		});
		return present(updated);
	}
	async previewPersonalBaseline(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		return {
			messages: await this.db.emailMessage.count({
				where: readableMailMessages(userId),
			}),
			overridden: await this.db.mailPersonalState.count({
				where: { userId, message: readableMailMessages(userId) },
			}),
			policy:
				"Unchanged messages retain the existing legacy baseline; new personal changes are isolated. No historical messages are enrolled automatically.",
		};
	}
	private async activeOwner(client: Pick<Db, "member">, userId: string | null) {
		if (!userId) return false;
		const member = await client.member.findFirst({
			where: { userId, organizationId: WORKSPACE_ID },
			select: { role: true },
		});
		return !!member && isWorkspaceRole(member.role);
	}
	private async readable(
		client: Pick<Db, "emailMessage">,
		threadId: string,
		userId: string,
	) {
		if (
			!(await client.emailMessage.count({
				where: { threadId, ...readableMailMessages(userId) },
			}))
		)
			throw new NotFoundException("Mail conversation not found.");
	}
}
function present(row: Prisma.MailWorkGetPayload<object>) {
	return {
		threadId: row.threadId,
		ownerId: row.ownerId,
		status: row.status,
		version: row.version,
		snoozedUntil: row.snoozedUntil?.toISOString() ?? null,
		followUpAt: row.followUpAt?.toISOString() ?? null,
		updatedAt: row.updatedAt.toISOString(),
	};
}
