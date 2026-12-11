import { type Db, Prisma } from "@crm/db";
import { contactDisplayName } from "@crm/db/contact-display-name";
import {
	mailboxAccountCopies,
	ownMailMessages,
	readableMailMessages,
} from "@crm/db/mail-access";
import { BadRequestException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import {
	mailAggregateReadScopes,
	mailMessagePredicate,
} from "./mail-aggregate-where";
import {
	mailCopyDirectionWhere,
	mailCopyProjection,
	mailCopyWhere,
	mailViewContext,
} from "./mail-copy-direction";
import {
	type CorrespondenceIdentity,
	correspondenceMessageIds,
	correspondenceQuery,
} from "./mail-correspondence";
import { readableMailFolderContext } from "./mail-folder-access";
import { ownerMailView } from "./mail-owner-view";
import { personalMailWhere, personalProjection } from "./mail-personal-state";
import {
	discardedProviderMailWhere,
	isDiscardedProviderFolder,
	type MailFolderContext,
	type MailSearch,
	mailFolderMailboxWhere,
	mailFolderWhere,
	mailSearchWhere,
} from "./mail-search";

export type MailListInput = MailSearch &
	MailFolderContext & {
		aggregate?: boolean;
		page?: number;
		pinState?: "all" | "pinned" | "unpinned";
		correspondence?: CorrespondenceIdentity;
		bulkOnly?: boolean;
		excludeBulk?: boolean;
		mailOwnerIds?: string[];
		mailboxAccountIds?: string[];
		replyState?: "all" | "replied" | "unreplied";
		companySearch?: string;
		systemTagIds?: string[];
		systemTagMatch?: "ALL" | "ANY";
		folder: string;
		scope?: "mine" | "shared";
		cursor?: string;
		limit?: number;
		q?: string;
		keywordField?: "all" | "subject" | "body" | "attachment";
		unreadOnly?: boolean;
		starredOnly?: boolean;
		readState?: "all" | "unread" | "read";
		starState?: "all" | "starred" | "unstarred";
		mailDirection?: "all" | "received" | "sent";
		sendState?: "all" | "failed" | "succeeded";
		companyId?: string;
		contactId?: string;
		state?: "active" | "trash";
		link?: "all" | "linked" | "unlinked";
		category?: "INQUIRY" | "PROMOTION" | "NOTIFICATION" | "OTHER";
	};

function listRecipients(value: Prisma.JsonValue) {
	if (!Array.isArray(value)) return [];
	return value
		.flatMap((entry) => {
			if (!entry || typeof entry !== "object" || Array.isArray(entry))
				return [];
			const { kind, email, name } = entry as Record<string, unknown>;
			if (kind !== "to" || typeof email !== "string") return [];
			return [{ email, name: typeof name === "string" && name ? name : null }];
		})
		.slice(0, 5);
}

const ATTACHMENT_KEYWORD_ID_LIMIT = 5000;

async function attachmentKeywordWhere(
	db: Db,
	filename: Prisma.StringFilter,
): Promise<Prisma.EmailMessageWhereInput> {
	const rows = await db.emailAttachment.findMany({
		where: { filename },
		select: { messageId: true },
		distinct: ["messageId"],
		take: ATTACHMENT_KEYWORD_ID_LIMIT + 1,
	});
	if (rows.length > ATTACHMENT_KEYWORD_ID_LIMIT)
		return { attachments: { some: { filename } } };
	return { id: { in: rows.map((row) => row.messageId) } };
}

export function mailListScope(
	userId: string | undefined,
	scope: "mine" | "shared" = "mine",
	mailboxAccountId?: string,
	legacyMailbox?: MailListInput["legacyMailbox"],
): Prisma.EmailMessageWhereInput {
	const base =
		scope === "mine"
			? ownMailMessages(userId)
			: {
					AND: [readableMailMessages(userId), { NOT: ownMailMessages(userId) }],
				};
	if (!mailboxAccountId) return base;
	return { AND: [base, mailboxAccountCopies(mailboxAccountId, legacyMailbox)] };
}

export async function mailListSelection(
	db: Db,
	input: MailListInput,
	userId: string | undefined,
) {
	const identityByMessage =
		userId && input.correspondence
			? await correspondenceMessageIds(db, userId)
			: new Map<string, CorrespondenceIdentity>();
	const customerContext =
		input.companySearch?.trim() && userId
			? (currentAccess() ??
				(await new AccessService(db).requestContext(
					userId,
					"google.threads",
					false,
				)))
			: undefined;
	const baseScope = input.mailOwnerIds
		? { OR: input.mailOwnerIds.map((ownerId) => ownerMailView(input, ownerId)) }
		: mailListScope(
				userId,
				input.scope,
				input.mailboxAccountId,
				input.legacyMailbox,
			);
	const scope: Prisma.EmailMessageWhereInput = input.mailboxes?.length
		? {
				AND: [
					baseScope,
					{
						OR: input.mailboxes.map((account) =>
							mailboxAccountCopies(account.id, account.legacy),
						),
					},
				],
			}
		: baseScope;
	const personal = (
		state: Parameters<typeof personalMailWhere>[1],
	): Prisma.EmailMessageWhereInput =>
		input.mailOwnerIds
			? {
					OR: input.mailOwnerIds.map((ownerId) => ({
						AND: [
							ownerMailView(input, ownerId),
							personalMailWhere(ownerId, state),
						],
					})),
				}
			: personalMailWhere(userId, state);
	const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
	const trash = input.folder === "crm-trash" || input.state === "trash";
	const readableContext: MailFolderContext = input.mailOwnerIds
		? {
				...input,
				access: {
					account: { userId: { in: input.mailOwnerIds } },
					zohoMailbox: { userId: { in: input.mailOwnerIds } },
					copy: { userId: { in: input.mailOwnerIds } },
				},
			}
		: await readableMailFolderContext(db, userId, input, {
				resolveIds: input.aggregate === false,
			});
	const copyWhere: Prisma.EmailMessageSyncWhereInput = input.mailOwnerIds
		? {
				AND: [
					{ userId: { in: input.mailOwnerIds } },
					...(input.mailboxes?.length
						? [
								{
									OR: input.mailboxes.map((account) =>
										mailCopyWhere({
											...readableContext,
											mailboxAccountId: account.id,
											legacyMailbox: account.legacy,
										}),
									),
								},
							]
						: []),
				],
			}
		: input.mailboxes?.length
			? {
					OR: input.mailboxes.map((account) =>
						mailCopyWhere(
							{
								...readableContext,
								mailboxAccountId: account.id,
								legacyMailbox: account.legacy,
							},
							userId,
							input.scope ?? "mine",
						),
					),
				}
			: mailCopyWhere(readableContext, userId, input.scope ?? "mine");
	const folderContext = input.mailOwnerIds
		? readableContext
		: mailViewContext(readableContext, userId, input.scope ?? "mine");
	const scopedFolder = (
		predicate: (context: MailFolderContext) => Prisma.EmailMessageWhereInput,
		context: MailFolderContext,
	): Prisma.EmailMessageWhereInput =>
		input.mailboxes?.length
			? {
					OR: input.mailboxes.map((account) =>
						predicate({
							...context,
							mailboxAccountId: account.id,
							legacyMailbox: account.legacy,
						}),
					),
				}
			: predicate(context);
	const folderWhere = (folder: string) =>
		scopedFolder(
			(context) => mailFolderWhere(folder, context),
			input.mailboxes?.length || folder === "inbox" || folder === "sent"
				? folderContext
				: readableContext,
		);
	const messageFilters: Prisma.EmailMessageWhereInput[] = [
		scope,
		personal(trash ? "trash" : "active"),
		...mailSearchWhere(input, userId, input.mailOwnerIds),
	];
	if (input.folder === "inbox")
		messageFilters.push(folderWhere("inbox"), personal("unarchived"));
	else if (input.folder === "crm-archive")
		messageFilters.push(personal("archived"));
	else if (input.folder === "sent") messageFilters.push(folderWhere("sent"));
	else if (input.folder !== "all" && input.folder !== "crm-trash") {
		messageFilters.push(folderWhere(input.folder));
	}
	if (input.q?.trim()) {
		const text = { contains: input.q.trim(), mode: "insensitive" as const };
		if (input.keywordField === "subject")
			messageFilters.push({ subject: text });
		else if (input.keywordField === "body") messageFilters.push({ body: text });
		else {
			const attachmentWhere = await attachmentKeywordWhere(db, text);
			messageFilters.push(
				input.keywordField === "attachment"
					? attachmentWhere
					: {
							OR: [
								{ subject: text },
								{ fromEmail: text },
								{ fromName: text },
								{ body: text },
								attachmentWhere,
							],
						},
			);
		}
	}
	if (input.unreadOnly) messageFilters.push(personal("unread"));
	if (input.pinState === "pinned" || input.pinState === "unpinned")
		messageFilters.push({
			OR: (input.mailOwnerIds ?? [userId]).map((ownerId) => ({
				AND: [
					...(input.mailOwnerIds ? [ownMailMessages(ownerId)] : []),
					{
						personalStates: {
							[input.pinState === "pinned" ? "some" : "none"]: {
								userId: ownerId,
								pinned: true,
							},
						},
					},
				],
			})),
		});
	if (input.starredOnly || input.starState === "starred")
		messageFilters.push(personal("starred"));
	if (input.readState === "unread") messageFilters.push(personal("unread"));
	if (input.aggregate === false && input.readState === "read")
		messageFilters.push(personal("read"));
	if (input.aggregate === false && input.starState === "unstarred")
		messageFilters.push(personal("unstarred"));
	if (input.mailDirection === "received" || input.mailDirection === "sent")
		messageFilters.push(
			mailCopyDirectionWhere(
				input.mailDirection === "sent" ? "OUTBOUND" : "INBOUND",
				copyWhere,
			),
		);
	if (input.correspondence) {
		const matching = [...identityByMessage]
			.filter(([, identity]) => identity === input.correspondence)
			.map(([id]) => id);
		const other = [...identityByMessage]
			.filter(([, identity]) => identity !== input.correspondence)
			.map(([id]) => id);
		messageFilters.push(
			matching.length > 20000 && other.length < matching.length
				? { NOT: { id: { in: other } } }
				: { id: { in: matching } },
		);
	}
	if ((input.bulkOnly || input.excludeBulk) && userId) {
		const jobs = await db.mailSendJob.findMany({
			where: { userId, bulkId: { not: null }, attemptId: { not: null } },
			select: { attemptId: true },
		});
		const attempts = await db.emailSendAttempt.findMany({
			where: {
				userId,
				id: {
					in: jobs.flatMap((job) => (job.attemptId ? [job.attemptId] : [])),
				},
			},
			select: { messageId: true },
		});
		messageFilters.push({
			rfcMessageId: input.bulkOnly
				? { in: attempts.map((row) => row.messageId) }
				: { notIn: attempts.map((row) => row.messageId) },
		});
	}
	if (input.systemTagIds?.length)
		messageFilters.push({
			systemTagIds:
				input.systemTagMatch === "ALL"
					? { hasEvery: input.systemTagIds }
					: { hasSome: input.systemTagIds },
		});
	if (input.replyState === "replied" || input.replyState === "unreplied") {
		const replies = {
			AND: [
				input.scope === "shared" && !input.mailOwnerIds
					? readableMailMessages(userId)
					: scope,
				...(input.scope === "shared" && !input.mailOwnerIds
					? [{ syncs: { some: copyWhere } }]
					: []),
				mailCopyDirectionWhere("OUTBOUND", copyWhere),
				{ autoResponse: false },
			],
		};
		messageFilters.push(
			mailCopyDirectionWhere("INBOUND", copyWhere),
			input.replyState === "replied"
				? { replies: { some: replies } }
				: { replies: { none: replies } },
		);
	}
	if (input.sendState === "failed" || input.sendState === "succeeded") {
		const attempts = userId
			? await db.emailSendAttempt.findMany({
					where: {
						userId: input.mailOwnerIds ? { in: input.mailOwnerIds } : userId,
						outcome: input.sendState === "failed" ? "REJECTED" : "ACCEPTED",
					},
					select: { messageId: true },
					distinct: ["messageId"],
				})
			: [];
		messageFilters.push({
			rfcMessageId: { in: attempts.map((attempt) => attempt.messageId) },
		});
	}
	const inboxMessage = {
		NOT: scopedFolder(discardedProviderMailWhere, folderContext),
	};
	const visible = {
		AND: [
			scope,
			personal(trash ? "trash" : "active"),
			...(input.folder === "inbox"
				? [
						input.mailboxes && input.mailboxes.length > 1
							? { OR: [inboxMessage, folderWhere("inbox")] }
							: inboxMessage,
					]
				: isDiscardedProviderFolder(input.folder)
					? [folderWhere(input.folder)]
					: []),
		],
	};
	const companySearch = input.companySearch?.trim();
	const threadFields: Prisma.EmailThreadWhereInput = {
		...(input.aggregate !== false &&
		(input.readState === "read" || input.starState === "unstarred")
			? {
					AND: [
						...(input.readState === "read"
							? [
									{
										messages: {
											none: {
												AND: [visible, personal("unread")],
											},
										},
									},
								]
							: []),
						...(input.starState === "unstarred"
							? [
									{
										messages: {
											none: {
												AND: [visible, personal("starred")],
											},
										},
									},
								]
							: []),
					],
				}
			: {}),
		...(input.companyId ? { companyId: input.companyId } : {}),
		...(input.contactId ? { contactId: input.contactId } : {}),
		...(companySearch
			? {
					OR: [
						{
							company: {
								is: {
									AND: [
										customerContext?.readScopes?.Company ??
											customerContext?.scopes.Company ??
											{},
									],
									OR: [
										"name",
										"shortName",
										"customerNumber",
										"domain",
										"website",
										"email",
										"phone",
									].map((field) => ({
										[field]: {
											contains: companySearch,
											mode: "insensitive",
										},
									})),
								},
							},
						},
						{
							contact: {
								is: {
									AND: [
										customerContext?.readScopes?.Contact ??
											customerContext?.scopes.Contact ??
											{},
									],
									OR: [
										"firstName",
										"lastName",
										"nickname",
										"email",
										"phone",
									].map((field) => ({
										[field]: {
											contains: companySearch,
											mode: "insensitive",
										},
									})),
								},
							},
						},
					],
				}
			: {}),
		...(input.category ? { category: input.category } : {}),
		...(input.link === "linked"
			? { NOT: { companyId: null, contactId: null } }
			: input.link === "unlinked"
				? { companyId: null, contactId: null }
				: {}),
	};
	return {
		identityByMessage,
		scope,
		personal,
		limit,
		trash,
		copyWhere,
		folderWhere,
		threadFields,
		threadFilters: {
			...threadFields,
			messages: { some: { AND: messageFilters } },
		},
		messageFilters,
		visible,
	};
}

export async function listMailThreads(
	db: Db,
	input: MailListInput,
	userId: string | undefined,
) {
	const {
		identityByMessage,
		scope,
		personal,
		limit,
		copyWhere,
		folderWhere,
		threadFields,
		threadFilters,
		messageFilters,
		visible,
	} = await mailListSelection(db, input, userId);
	const aggregate = input.aggregate !== false;
	let having: Prisma.EmailMessageScalarWhereWithAggregatesInput | undefined;
	if (input.cursor) {
		const separator = input.cursor.lastIndexOf("|");
		const date = new Date(input.cursor.slice(0, separator));
		const id = input.cursor.slice(separator + 1);
		if (separator < 1 || !id || !Number.isFinite(date.getTime())) {
			throw new BadRequestException("Invalid mail cursor.");
		}
		having = {
			OR: [
				{ sentAt: { _max: { lt: date } } },
				{
					AND: [
						{ sentAt: { _max: { equals: date } } },
						{ [aggregate ? "threadId" : "id"]: { lt: id } },
					],
				},
			],
		};
	}
	const rowWhere: Prisma.EmailMessageWhereInput = {
		AND: aggregate ? visible.AND : messageFilters,
		thread: aggregate ? threadFilters : threadFields,
	};
	const totalQuery = input.page
		? aggregate
			? db.emailThread.count({ where: threadFilters })
			: db.emailMessage.count({ where: rowWhere })
		: Promise.resolve(null);
	const firstThreadIds = async () => {
		if (!aggregate || input.cursor || (input.page && input.page !== 1))
			return undefined;
		const ids = new Set<string>();
		const batchSize = (limit + 1) * 2;
		for (let attempt = 0; attempt < 3; attempt++) {
			const candidates = await db.emailMessage.findMany({
				where: { ...rowWhere, threadId: { notIn: [...ids] } },
				select: { threadId: true },
				orderBy: [{ sentAt: "desc" }, { threadId: "desc" }, { id: "desc" }],
				take: batchSize,
			});
			for (const candidate of candidates) ids.add(candidate.threadId);
			if (ids.size >= limit + 1 || candidates.length < batchSize)
				return [...ids].slice(0, limit + 1);
		}
		return undefined;
	};
	const loadGroups = (pageNumber: number, threadIds?: string[]) =>
		db.emailMessage.groupBy({
			by: aggregate ? ["threadId"] : ["threadId", "id"],
			where: {
				...rowWhere,
				...(threadIds ? { threadId: { in: threadIds } } : {}),
			},
			_max: { sentAt: true },
			_min: { sentAt: true },
			_count: { _all: true },
			having,
			orderBy: [
				{ _max: { sentAt: "desc" } },
				...(aggregate
					? [{ threadId: "desc" as const }]
					: [{ id: "desc" as const }]),
			],
			skip: input.page ? (pageNumber - 1) * limit : undefined,
			take: limit + 1,
		});
	const totalPromise = Promise.resolve(totalQuery);
	const loadPage = async () => {
		const requestedGroups = await firstThreadIds().then((ids) =>
			loadGroups(input.page ?? 1, ids),
		);
		let pageNumber = input.page ?? 1;
		if (pageNumber > 1) {
			const total = await totalPromise;
			pageNumber = Math.min(
				pageNumber,
				Math.max(1, Math.ceil((total ?? 0) / limit)),
			);
		}
		const groups =
			input.page && pageNumber !== input.page
				? await loadGroups(pageNumber)
				: requestedGroups;
		const page = groups.slice(0, limit);
		const rows = await db.emailThread.findMany({
			where: {
				id: { in: page.map((row) => row.threadId) },
				messages: { some: scope },
			},
			select: {
				id: true,
				work: { select: { version: true } },
				company: { select: { id: true, name: true } },
				contact: {
					select: { id: true, firstName: true, lastName: true, nickname: true },
				},
				messages: {
					where: {
						AND: [
							...visible.AND,
							...(input.folder === "sent" ? [folderWhere("sent")] : []),
							...(!aggregate
								? [{ id: { in: page.map((group) => group.id) } }]
								: []),
						],
					},
					orderBy: [{ sentAt: "desc" }, { id: "desc" }],
					take: aggregate ? 1 : undefined,
					select: {
						attachments: {
							select: { id: true, filename: true, size: true },
							take: 20,
						},
						id: true,
						rfcMessageId: true,
						syncedByUserId: true,
						subject: true,
						direction: true,
						syncs: {
							where: input.mailOwnerIds
								? {
										AND: [
											copyWhere,
											{
												OR: input.mailOwnerIds.map((ownerId) => ({
													userId: ownerId,
													message: { is: ownerMailView(input, ownerId) },
												})),
											},
										],
									}
								: copyWhere,
							orderBy: [{ createdAt: "desc" }, { id: "desc" }],
							select: { direction: true, userId: true },
						},
						fromEmail: true,
						fromName: true,
						recipients: true,
						snippet: true,
						sentAt: true,
						isRead: true,
						starred: true,
						personalStates: {
							where: {
								userId: input.mailOwnerIds
									? { in: input.mailOwnerIds }
									: userId,
							},
							select: {
								userId: true,
								isRead: true,
								starred: true,
								pinned: true,
							},
							...(input.mailOwnerIds ? {} : { take: 1 }),
						},
					},
				},
			},
		});
		const [identities, starred, owned, attachmentMessages, deliveries, unread] =
			await Promise.all([
				userId && !input.correspondence
					? correspondenceMessageIds(
							db,
							userId,
							rows.flatMap((row) => row.messages.map((message) => message.id)),
						)
					: identityByMessage,
				aggregate
					? db.emailMessage.groupBy({
							by: ["threadId"],
							where: {
								AND: [...visible.AND, personal("starred")],
								threadId: { in: page.map((row) => row.threadId) },
							},
						})
					: [],
				db.emailMessage.groupBy({
					by: ["threadId"],
					where: {
						...ownMailMessages(userId),
						threadId: { in: page.map((row) => row.threadId) },
					},
				}),
				db.emailMessage.findMany({
					where: {
						...visible,
						threadId: { in: page.map((row) => row.threadId) },
						attachments: { some: {} },
					},
					select: { id: true, threadId: true },
				}),
				userId
					? db.emailSendAttempt.findMany({
							where: {
								userId: input.mailOwnerIds
									? { in: input.mailOwnerIds }
									: userId,
								messageId: {
									in: rows.flatMap((row) =>
										row.messages.map((message) => message.rfcMessageId),
									),
								},
							},
							select: { messageId: true, outcome: true },
						})
					: [],
				aggregate && input.folder !== "sent"
					? db.emailMessage.groupBy({
							by: ["threadId"],
							where: {
								AND: [...visible.AND, personal("unread")],
								threadId: { in: page.map((row) => row.threadId) },
							},
						})
					: [],
			]);
		const fileAttachments = (
			await Promise.all(
				Array.from(
					{ length: Math.ceil(attachmentMessages.length / 2000) },
					(_, index) =>
						db.$queryRaw<{ id: string; messageId: string }[]>(Prisma.sql`
							SELECT file.id, grouped."messageId"
							FROM (
								SELECT
									a."messageId",
									array_agg(a.id) AS ids,
									array_agg(a."contentId") AS cids
								FROM "emailAttachment" a
								WHERE a."messageId" = ANY(${attachmentMessages
									.slice(index * 2000, (index + 1) * 2000)
									.map((message) => message.id)}::text[])
								GROUP BY a."messageId"
							) grouped
							JOIN "emailMessage" m ON m.id = grouped."messageId"
							CROSS JOIN LATERAL (
								SELECT CASE
									WHEN array_remove(grouped.cids, NULL) <> '{}'
									THEN lower(m."bodyHtml" COLLATE "C")
								END AS html
								OFFSET 0
							) body
							CROSS JOIN LATERAL unnest(grouped.ids, grouped.cids) AS file(id, cid)
							WHERE file.cid IS NULL
								OR body.html IS NULL
								OR strpos(
									body.html,
									lower(('cid:' || btrim(file.cid, '<> ')) COLLATE "C")
								) = 0
						`),
				),
			)
		).flat();
		const fileAttachmentIds = new Set(fileAttachments.map((file) => file.id));
		const messageAttachmentCounts = new Map<string, number>();
		for (const file of fileAttachments)
			messageAttachmentCounts.set(
				file.messageId,
				(messageAttachmentCounts.get(file.messageId) ?? 0) + 1,
			);
		const unreadIds = new Set(unread.map((row) => row.threadId));
		const ownedIds = new Set(owned.map((row) => row.threadId));
		const attachmentCounts = new Map<string, number>();
		for (const message of attachmentMessages) {
			attachmentCounts.set(
				message.threadId,
				(attachmentCounts.get(message.threadId) ?? 0) +
					(messageAttachmentCounts.get(message.id) ?? 0),
			);
		}
		const deliveryByMessage = new Map(
			deliveries.map((delivery) => [delivery.messageId, delivery.outcome]),
		);
		const starredIds = new Set(starred.map((row) => row.threadId));
		const byId = new Map(rows.map((row) => [row.id, row]));
		const last = page.at(-1);
		return {
			threads: page.flatMap((group) => {
				const row = byId.get(group.threadId);
				const latest = aggregate
					? row?.messages[0]
					: row?.messages.find((message) => message.id === group.id);
				if (!row || !latest || !group._min.sentAt || !group._max.sentAt)
					return [];
				const viewOwner = input.mailOwnerIds
					? (latest.syncs[0]?.userId ?? latest.syncedByUserId ?? undefined)
					: userId;
				const projected = {
					...latest,
					attachments: latest.attachments
						.filter((file) => fileAttachmentIds.has(file.id))
						.slice(0, 5),
					personalStates: input.mailOwnerIds
						? latest.personalStates.filter(
								(state) => state.userId === viewOwner,
							)
						: latest.personalStates,
				};
				return [
					{
						id: row.id,
						rowKey: aggregate ? row.id : group.id,
						workVersion: row.work?.version ?? null,
						correspondence: identities.get(latest.id) ?? "OTHER",
						subject: latest.subject,
						messageCount: group._count._all,
						attachmentCount: aggregate
							? (attachmentCounts.get(row.id) ?? 0)
							: (messageAttachmentCounts.get(latest.id) ?? 0),
						canManage: !input.mailOwnerIds && ownedIds.has(row.id),
						subordinateId: input.mailOwnerIds
							? (latest.syncs[0]?.userId ??
								(latest.syncedByUserId &&
								input.mailOwnerIds.includes(latest.syncedByUserId)
									? latest.syncedByUserId
									: null))
							: null,
						firstMessageAt: group._min.sentAt.toISOString(),
						lastMessageAt: group._max.sentAt.toISOString(),
						unread:
							input.folder !== "sent" &&
							(aggregate
								? unreadIds.has(row.id)
								: !personalProjection(projected).isRead),
						starred: aggregate
							? starredIds.has(row.id)
							: personalProjection(projected).starred,
						linked: Boolean(row.company || row.contact),
						company: row.company,
						contact: row.contact
							? {
									id: row.contact.id,
									name: contactDisplayName(row.contact),
								}
							: null,
						latest: {
							_count: {
								attachments: messageAttachmentCounts.get(latest.id) ?? 0,
							},
							...personalProjection(
								mailCopyProjection(projected, viewOwner, input.folder),
							),
							recipients: listRecipients(latest.recipients),
							deliveryOutcome:
								deliveryByMessage.get(latest.rfcMessageId) ?? null,
						},
					},
				];
			}),
			nextCursor:
				groups.length > limit && last?._max.sentAt
					? `${last._max.sentAt.toISOString()}|${aggregate ? last.threadId : last.id}`
					: null,
		};
	};
	const [total, result] = await Promise.all([totalPromise, loadPage()]);
	const pages = total === null ? null : Math.max(1, Math.ceil(total / limit));
	return {
		threads: result.threads,
		total,
		page: input.page ? Math.min(input.page, pages ?? 1) : 1,
		pages,
		nextCursor: result.nextCursor,
	};
}

export async function countMailFolders(
	db: Db,
	userId: string | undefined,
	scope: Prisma.EmailMessageWhereInput,
	mailboxAccountId?: string,
	legacyMailbox?: MailFolderContext["legacyMailbox"],
	view: "mine" | "shared" = "mine",
) {
	const readableContext = await readableMailFolderContext(
		db,
		userId,
		{ mailboxAccountId, legacyMailbox },
		{ resolveIds: true },
	);
	const folderContext = mailViewContext(readableContext, userId, view);
	const [folders, accountFolders] = await Promise.all([
		db.zohoMailboxFolder.findMany({
			where: {
				mailbox: mailFolderMailboxWhere(readableContext),
				OR: [
					{ mailbox: { userId } },
					{ messages: { some: scope } },
					{ copies: { some: { message: scope } } },
				],
			},
			select: { path: true, kind: true },
		}),
		db.mailboxAccountFolder.findMany({
			where: {
				...(mailboxAccountId
					? { mailboxAccountId }
					: { mailboxAccount: readableContext.access?.account }),
				OR: [
					{ mailboxAccount: { userId } },
					{ messageSyncs: { some: { message: scope } } },
					{ labels: { some: { sync: { message: scope } } } },
				],
			},
			select: { path: true, kind: true, name: true },
		}),
	]);
	const definitions = new Map<
		string,
		{ path: string; kind: string; name?: string | null }
	>();
	for (const folder of [...folders, ...accountFolders])
		definitions.set(
			folder.kind === "OTHER" ? folder.path : folder.kind,
			folder,
		);
	if (!definitions.has("INBOX"))
		definitions.set("INBOX", { path: "inbox", kind: "INBOX" });
	if (!definitions.has("SENT"))
		definitions.set("SENT", { path: "sent", kind: "SENT" });
	const folderList = [...definitions.values()];
	const inboxIndex = folderList.findIndex((folder) => folder.kind === "INBOX");
	const counts = userId
		? await groupMailFolderCounts(
				db,
				userId,
				scope,
				folderList,
				inboxIndex,
				folderContext,
				readableContext,
			)
		: [];
	const totalByFolder = new Map<number, { total: number; unread: number }>();
	const byIdentity = new Map<
		CorrespondenceIdentity,
		{ total: number; unread: number }
	>();
	for (const row of counts) {
		const count = totalByFolder.get(row.folder) ?? { total: 0, unread: 0 };
		count.total += row.total;
		count.unread += row.unread;
		totalByFolder.set(row.folder, count);
		if (row.identity) byIdentity.set(row.identity, row);
	}
	const ordinary = folderList.map((folder, index) => ({
		...folder,
		name: folder.name ?? null,
		...(totalByFolder.get(index) ?? { total: 0, unread: 0 }),
	}));
	const identityCounts = (
		["CUSTOMER", "COLLEAGUE", "ADDRESS_BOOK", "OTHER"] as const
	).map((kind) => ({
		path: kind,
		kind: "IDENTITY",
		name: null,
		total: byIdentity.get(kind)?.total ?? 0,
		unread: byIdentity.get(kind)?.unread ?? 0,
	}));
	return [...ordinary, ...identityCounts];
}

async function groupMailFolderCounts(
	db: Db,
	userId: string,
	scope: Prisma.EmailMessageWhereInput,
	folders: { kind: string; path: string }[],
	inboxIndex: number,
	folderContext: MailFolderContext,
	readableContext: MailFolderContext,
) {
	const candidates = folders.map(({ kind, path }, folder) => ({
		folder,
		kind,
		path,
	}));
	const customPath = "custom folder path";
	const labelPath = "label:custom folder path";
	const correspondence = await correspondenceQuery(
		db,
		userId,
		Prisma.sql`JOIN matched inbox ON inbox.id = m.id AND inbox.folder = ${inboxIndex}::int`,
	);
	return db.$queryRaw<
		{
			folder: number;
			identity: CorrespondenceIdentity | null;
			total: number;
			unread: number;
		}[]
	>(Prisma.sql`
		WITH matched AS MATERIALIZED (
			SELECT m.id, candidate.folder, NOT COALESCE(s."isRead", m."isRead") AS unread
			FROM "emailMessage" m
			LEFT JOIN "mailPersonalState" s ON s."messageId" = m.id AND s."userId" = ${userId}
			CROSS JOIN jsonb_to_recordset(${JSON.stringify(candidates)}::jsonb)
				AS candidate(folder int, kind text, path text)
			WHERE ${mailMessagePredicate({ AND: [scope, ...mailAggregateReadScopes("EmailMessage")] })}
			  AND (CASE WHEN s."messageId" IS NULL THEN m."deletedAt" ELSE s."deletedAt" END) IS NULL
			  AND CASE
				WHEN candidate.kind = 'INBOX' THEN s."archivedAt" IS NULL
					AND ${mailMessagePredicate(mailFolderWhere("inbox", folderContext))}
				WHEN candidate.kind = 'SENT' THEN ${mailMessagePredicate(mailFolderWhere("sent", folderContext))}
				WHEN candidate.path = 'inbox' THEN ${mailMessagePredicate(mailFolderWhere("inbox", readableContext))}
				WHEN candidate.path = 'sent' THEN ${mailMessagePredicate(mailFolderWhere("sent", readableContext))}
				WHEN left(candidate.path, 6) = 'label:' THEN
					${mailMessagePredicate(mailFolderWhere(labelPath, readableContext), labelPath)}
				ELSE ${mailMessagePredicate(mailFolderWhere(customPath, readableContext), customPath)}
			  END
		), identities AS (${correspondence})
		SELECT matched.folder, identities.identity, count(*)::int AS total,
			(count(*) FILTER (WHERE matched.unread))::int AS unread
		FROM matched
		LEFT JOIN identities ON identities.id = matched.id AND matched.folder = ${inboxIndex}::int
		GROUP BY matched.folder, identities.identity
	`);
}
