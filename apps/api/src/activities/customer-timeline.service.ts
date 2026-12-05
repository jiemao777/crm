import type { Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { ordinaryActivityPoolBoundary } from "@crm/db/access-runtime";
import { customerActivityMailScope } from "@crm/db/customer-activity-mail";
import {
	downloadableMailMessages,
	ownMailMessages,
	readableMailMessages,
} from "@crm/db/mail-access";
import { Injectable, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import { mailCopyProjection, mailCopyWhere } from "../mail/mail-copy-direction";
import { readableMailFolderContext } from "../mail/mail-folder-access";
import { customerTimelineSenderEmails } from "../mail/mail-reading-customer";
import type { CustomerTimelineInput } from "./activities.contracts";
import { entrySelect, serializeEntry } from "./activities.service";
import {
	customerMailAttachments,
	deduplicateQuotedImagePreviews,
} from "./customer-mail-attachments";
import {
	type CustomerTimelineIndex,
	customerTimelinePage,
} from "./customer-timeline-page";

@Injectable()
export class CustomerTimelineService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(input: CustomerTimelineInput, userId: string) {
		const effective = await new AccessService(this.db).effective(userId);
		const canReadMail =
			!effective.enabled ||
			grantScopes(effective.grants, "mail", "read").length > 0;
		const canReadActivity =
			!effective.enabled ||
			grantScopes(effective.grants, "followup", "read").length > 0;
		const canDownload =
			!effective.enabled ||
			grantScopes(effective.grants, "mail", "download").length > 0;
		const folder = await readableMailFolderContext(this.db, userId);
		const grants = canDownload
			? effective.enabled
				? await this.db.accessMailboxGrant.findMany({
						where: { recipientId: userId, canRead: true, canDownload: true },
						select: { ownerId: true },
					})
				: await this.db.mailboxShare.findMany({
						where: { recipientId: userId },
						select: { ownerId: true },
					})
			: [];
		return this.db.$transaction(
			async (tx) => {
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PRIVATE" },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const scope = await customerActivityMailScope(tx, input);
				const text = { contains: input.query, mode: "insensitive" as const };
				const activityWhere: Prisma.ActivityWhereInput = {
					companyId: input.companyId,
					emailThreadId: null,
					AND: [
						ordinaryActivityPoolBoundary(),
						...(canReadActivity ? [] : [{ id: { in: [] } }]),
						...(input.query
							? [{ OR: [{ subject: text }, { body: text }] }]
							: []),
					],
				};
				const senderEmails = canReadMail
					? await customerTimelineSenderEmails(tx, input.companyId, userId)
					: [];
				const customerMail: Prisma.EmailMessageWhereInput[] = [
					{
						thread: {
							activity: {
								is: {
									companyId: input.companyId,
									AND: [ordinaryActivityPoolBoundary()],
								},
							},
						},
					},
				];
				if (senderEmails.length)
					customerMail.push({
						AND: [ownMailMessages(userId)],
						direction: "INBOUND",
						deletedAt: null,
						fromEmail: { in: senderEmails, mode: "insensitive" },
						thread: {
							companyId: null,
							contactId: null,
							dealId: null,
							OR: [
								{ activity: null },
								{
									activity: {
										is: { companyId: null, contactId: null, dealId: null },
									},
								},
							],
						},
					});
				const messageWhere: Prisma.EmailMessageWhereInput = {
					AND: [
						readableMailMessages(userId),
						...(scope
							? [
									{
										OR: [
											scope,
											{
												AND: [
													ownMailMessages(userId),
													{
														thread: {
															activity: {
																is: {
																	AND: [
																		{
																			meta: {
																				path: ["source"],
																				equals:
																					"existing-mail-customer-reconciliation",
																			},
																		},
																		{
																			meta: {
																				path: ["sourceVerified"],
																				equals: true,
																			},
																		},
																	],
																},
															},
														},
													},
												],
											},
										],
									},
								]
							: []),
						{ OR: customerMail },
						...(canReadMail ? [] : [{ id: { in: [] } }]),
						...(input.query
							? [{ OR: [{ subject: text }, { body: text }, { snippet: text }] }]
							: []),
					],
				};
				const activities = await tx.activity.findMany({
					where: activityWhere,
					select: {
						id: true,
						type: true,
						occurredAt: true,
						createdAt: true,
						completedAt: true,
						calendarEvent: { select: { startsAt: true, isAllDay: true } },
					},
				});
				const messages = await tx.emailMessage.findMany({
					where: messageWhere,
					select: { id: true, sentAt: true },
				});
				const year = new Intl.DateTimeFormat("en", {
					timeZone: input.timeZone,
					year: "numeric",
				});
				const month = new Intl.DateTimeFormat("en", {
					timeZone: input.timeZone,
					month: "2-digit",
				});
				const index: CustomerTimelineIndex[] = [
					...activities.map((row) => {
						const at = row.occurredAt ?? row.createdAt;
						return {
							id: row.id,
							key: `activity:${row.id}`,
							kind: "activity" as const,
							at,
							year: row.calendarEvent?.isAllDay
								? String(row.calendarEvent.startsAt.getUTCFullYear())
								: year.format(at),
							type: row.type,
							month: row.calendarEvent?.isAllDay
								? String(row.calendarEvent.startsAt.getUTCMonth() + 1).padStart(
										2,
										"0",
									)
								: month.format(at),
							completed: row.completedAt !== null,
						};
					}),
					...messages.map((row) => ({
						id: row.id,
						key: `mail:${row.id}`,
						kind: "mail" as const,
						at: row.sentAt,
						year: year.format(row.sentAt),
						month: month.format(row.sentAt),
						type: "EMAIL",
						completed: false,
					})),
				];
				const { page, ...summary } = customerTimelinePage(index, input);
				const activityIds = page
					.filter((row) => row.kind === "activity")
					.map((row) => row.id);
				const messageIds = page
					.filter((row) => row.kind === "mail")
					.map((row) => row.id);
				const entries = await tx.activity.findMany({
					where: { AND: [activityWhere, { id: { in: activityIds } }] },
					select: entrySelect(userId, scope),
				});
				const mail = await tx.emailMessage.findMany({
					where: { AND: [messageWhere, { id: { in: messageIds } }] },
					select: {
						id: true,
						threadId: true,
						direction: true,
						fromEmail: true,
						fromName: true,
						recipients: true,
						subject: true,
						body: true,
						bodyHtml: true,
						snippet: true,
						sentAt: true,
						thread: {
							select: {
								activity: {
									select: {
										meta: true,
										createdBy: { select: { email: true } },
										contact: {
											select: {
												id: true,
												firstName: true,
												lastName: true,
												nickname: true,
											},
										},
									},
								},
							},
						},
						syncs: {
							where: mailCopyWhere(folder, userId),
							orderBy: [{ createdAt: "desc" }, { id: "desc" }],
							select: { direction: true, userId: true },
						},
						attachments: {
							select: {
								id: true,
								filename: true,
								mimeType: true,
								size: true,
								contentId: true,
							},
							orderBy: { filename: "asc" },
						},
					},
				});
				const downloadable =
					canDownload && messageIds.length
						? await tx.emailMessage.findMany({
								where: {
									AND: [
										messageWhere,
										{ id: { in: messageIds } },
										downloadableMailMessages(
											userId,
											grants.map((grant) => grant.ownerId),
										),
									],
								},
								select: { id: true },
							})
						: [];
				const downloadIds = new Set(downloadable.map((row) => row.id));
				const entryMap = new Map(
					entries.map((row) => [row.id, serializeEntry(row)]),
				);
				const mailMap = new Map(
					mail.map(({ bodyHtml, ...row }) => [
						row.id,
						{
							...mailCopyProjection(row, userId),
							...customerMailAttachments(bodyHtml, row.attachments),
							direction:
								reconciledSenderDirection(row) ??
								mailCopyProjection(row, userId).direction,
							thread: {
								activity: row.thread.activity
									? { contact: row.thread.activity.contact }
									: null,
							},
							body: row.body?.slice(0, 240) ?? null,
							sentAt: row.sentAt.toISOString(),
							recipients: recipientsOf(row.recipients),
						},
					]),
				);
				await deduplicateQuotedImagePreviews(
					tx,
					[...mailMap.values()].filter((message) =>
						downloadIds.has(message.id),
					),
				);
				const rows = page
					.map((row) => {
						const entry = entryMap.get(row.id);
						const message = mailMap.get(row.id);
						if (row.kind === "activity" && entry)
							return {
								key: row.key,
								groupKey: row.groupKey,
								entry,
								message: null,
								canDownload: false,
							};
						if (row.kind === "mail" && message)
							return {
								key: row.key,
								groupKey: row.groupKey,
								entry: null,
								message,
								canDownload: downloadIds.has(row.id),
							};
						return null;
					})
					.filter((row) => row !== null);
				return { ...summary, rows };
			},
			{ isolationLevel: "RepeatableRead", timeout: 30000 },
		);
	}
}

function reconciledSenderDirection(row: {
	direction: "INBOUND" | "OUTBOUND";
	fromEmail: string;
	syncs: { direction: "INBOUND" | "OUTBOUND" | null; userId: string }[];
	thread: {
		activity: { meta: Prisma.JsonValue; createdBy: { email: string } } | null;
	};
}) {
	const activity = row.thread.activity;
	const meta = activity?.meta;
	if (
		meta &&
		typeof meta === "object" &&
		!Array.isArray(meta) &&
		meta.source === "existing-mail-customer-reconciliation" &&
		meta.sourceVerified === true &&
		activity.createdBy.email.trim().toLowerCase() ===
			row.fromEmail.trim().toLowerCase()
	)
		return "OUTBOUND" as const;
	return null;
}

function recipientsOf(value: unknown) {
	if (!Array.isArray(value)) return [];
	return value.flatMap((entry: unknown) => {
		if (!entry || typeof entry !== "object") return [];
		const record = entry as Record<string, unknown>;
		if (typeof record.email !== "string" || record.kind === "bcc") return [];
		return [
			{
				email: record.email,
				name: typeof record.name === "string" ? record.name : null,
				kind: typeof record.kind === "string" ? record.kind : "to",
			},
		];
	});
}
