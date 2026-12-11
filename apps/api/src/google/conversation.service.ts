import { WORKSPACE_ID } from "@crm/auth";
import { ActivityType, type Db, EmailDirection, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { contactDisplayName } from "@crm/db/contact-display-name";
import {
	CustomerDuplicateScopeError,
	customerAutomaticMatchingScope,
} from "@crm/db/customer-duplicate-check";
import { fieldAllowed } from "@crm/db/customer-field-access";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { customerTimeZone } from "@crm/db/customer-time-zone";
import {
	downloadableMailMessages,
	ownMailMessages,
	readableMailMessages,
	readableMailThreads,
} from "@crm/db/mail-access";
import { validMailSystemTags } from "@crm/db/mail-system-tags";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { ActivityStampService } from "../crm/activity-stamp.service";
import { InjectDatabase } from "../database/database.constants";
import { mailCopyProjection, mailCopyWhere } from "../mail/mail-copy-direction";
import { readableMailFolderContext } from "../mail/mail-folder-access";
import type { MailListInput } from "../mail/mail-list";
import {
	countMailFolders,
	listMailThreads,
	mailListScope,
	mailListSelection,
} from "../mail/mail-list";
import {
	personalMailWhere,
	personalProjection,
	setPersonalMailState,
	setPersonalMessagePin,
} from "../mail/mail-personal-state";
import { mailReadingCustomerActions } from "../mail/mail-reading-customer";
import { persistMailReplyReference } from "../mail/mail-reply-reference";
import {
	applyUndoableMailState,
	type MailStateAction,
	undoMailState,
} from "../mail/mail-state-undo";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import { MailOrganizationService } from "../mail-organization/mail-organization.service";
import { GoogleMatchService } from "./google-match.service";
import {
	formatHeaderMessageId,
	messageReplyReferences,
	normaliseMessageId,
	snippetOf,
} from "./mime";
import { type Participant, recipientsOf } from "./participants";
import { uniqueIdentityIndex } from "./unique-identity-index";

@Injectable()
export class ConversationService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly match: GoogleMatchService,
		private readonly stamp: ActivityStampService,
		private readonly organization?: MailOrganizationService,
	) {}

	async undoableThreadState(
		input: { threadIds: string[]; action: MailStateAction },
		userId: string,
	) {
		await new AccessService(this.db).assert(
			userId,
			"mail",
			input.action === "trash" || input.action === "restore"
				? "delete"
				: "update",
		);
		return applyUndoableMailState(
			this.db,
			userId,
			input.threadIds,
			input.action,
		);
	}

	async undoThreadState(token: string, userId: string) {
		await new AccessService(this.db).assert(userId, "mail", "delete");
		return undoMailState(this.db, userId, token);
	}

	async thread(
		threadId: string,
		userId?: string,
		mailboxAccountId?: string,
		includeCustomerActions = false,
	) {
		await this.requireMember(userId);
		const account =
			mailboxAccountId && userId
				? await assertMailboxAccount(this.db, userId, mailboxAccountId, "read")
				: null;
		const folderContext = await readableMailFolderContext(this.db, userId, {
			mailboxAccountId,
			legacyMailbox: account?.legacyDefault
				? {
						userId: account.userId,
						email: account.email,
						provider: account.provider,
					}
				: undefined,
		});
		const messageScope = mailboxAccountId
			? mailListScope(
					userId,
					account?.userId === userId ? "mine" : "shared",
					mailboxAccountId,
					folderContext.legacyMailbox,
				)
			: readableMailMessages(userId);
		const copyWhere = mailCopyWhere(folderContext, userId);
		const thread = await this.db.emailThread.findFirst({
			where: { id: threadId, messages: { some: messageScope } },
			select: {
				id: true,
				companyId: true,
				contactId: true,
				subject: true,
				messageCount: true,
				firstMessageAt: true,
				lastMessageAt: true,
				company: {
					select: {
						id: true,
						name: true,
						timezone: true,
						poolState: true,
						website: true,
						country: true,
					},
				},
				contact: {
					select: { id: true, firstName: true, lastName: true, nickname: true },
				},
				deal: {
					select: { id: true, name: true, inquiryNo: true, stage: true },
				},
				messages: {
					where: messageScope,
					orderBy: [{ sentAt: "desc" }, { id: "desc" }],
					select: {
						id: true,
						direction: true,
						syncs: {
							where: copyWhere,
							orderBy: [{ createdAt: "desc" }, { id: "desc" }],
							select: { direction: true, userId: true, mailboxAddress: true },
						},
						fromEmail: true,
						fromName: true,
						recipients: true,
						subject: true,
						body: true,
						bodyHtml: true,
						snippet: true,
						sentAt: true,
						gmailMessageId: true,
						rfcMessageId: true,
						systemTagIds: true,
						isRead: true,
						starred: true,
						personalStates: {
							where: { userId },
							select: {
								isRead: true,
								starred: true,
								pinned: true,
								privateNote: true,
							},
							take: 1,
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
				},
			},
		});

		const latest = thread?.messages[0];
		const earliest = thread?.messages.at(-1);
		if (!thread || !latest || !earliest) {
			throw new NotFoundException(`No email thread with id ${threadId}.`);
		}

		const faces = await this.facesFor(
			thread.messages.map((message) => message.fromEmail),
		);

		const owned = await this.db.emailMessage.count({
			where: {
				id: { in: thread.messages.map((message) => message.id) },
				...ownMailMessages(userId),
			},
		});
		let canReply = owned === thread.messages.length;
		if (!canReply && userId) {
			const mailboxes = await new AccessService(this.db).mailboxes(userId);
			for (const mailbox of mailboxes.filter(
				(entry) => entry.canRead && entry.canSend,
			)) {
				if (
					await this.db.emailMessage.count({
						where: {
							id: latest.id,
							...ownMailMessages(mailbox.ownerId),
							...(mailbox.accountId
								? { syncs: { some: { mailboxAccountId: mailbox.accountId } } }
								: {}),
						},
					})
				) {
					canReply = true;
					break;
				}
			}
		}
		const context = currentAccess();
		let canDownload =
			!context || grantScopes(context.grants, "mail", "download").length > 0;
		if (canDownload && userId) {
			const effective = await new AccessService(this.db).effective(userId);
			const grants = effective.enabled
				? await this.db.accessMailboxGrant.findMany({
						where: { recipientId: userId, canRead: true, canDownload: true },
						select: { ownerId: true },
					})
				: await this.db.mailboxShare.findMany({
						where: { recipientId: userId },
						select: { ownerId: true },
					});
			const permitted = downloadableMailMessages(
				userId,
				grants.map((grant) => grant.ownerId),
			);
			canDownload =
				(await this.db.emailMessage.count({
					where: {
						id: { in: thread.messages.map((message) => message.id) },
						NOT: permitted,
					},
				})) === 0;
		}
		const canManage = owned === thread.messages.length;
		const { companyId, contactId, ...visibleThread } = thread;
		const visibleMessages = thread.messages.map((message) =>
			mailCopyProjection(message, userId),
		);
		const customerActions =
			includeCustomerActions && userId
				? await mailReadingCustomerActions(
						this.db,
						userId,
						{ companyId, contactId, messageCount: thread.messageCount },
						visibleMessages,
						new Set(
							thread.messages.flatMap((message) =>
								message.syncs.flatMap((copy) =>
									copy.mailboxAddress
										? [copy.mailboxAddress.trim().toLowerCase()]
										: [],
								),
							),
						),
						canManage,
					)
				: undefined;
		return {
			...visibleThread,
			canDownload,
			canReply,
			customerActions,
			subject: thread.messages[0]?.subject ?? null,
			messageCount: thread.messages.length,
			canManage,
			firstMessageAt: earliest.sentAt.toISOString(),
			lastMessageAt: latest.sentAt.toISOString(),
			messages: visibleMessages.map((message) => ({
				...personalProjection(message),
				privateNote: message.personalStates[0]?.privateNote ?? null,
				sentAt: message.sentAt.toISOString(),
				recipients: recipientsOf(message.recipients).filter(
					(recipient) => recipient.kind !== "bcc",
				),
				fromImageUrl: faces.get(message.fromEmail.toLowerCase()) ?? null,
				gmailUrl: message.gmailMessageId
					? `https://mail.google.com/mail/u/0/#all/${message.gmailMessageId}`
					: null,
			})),
		};
	}

	private async facesFor(addresses: string[]): Promise<Map<string, string>> {
		const emails = [
			...new Set(addresses.map((address) => address.toLowerCase())),
		];
		if (emails.length === 0) return new Map();

		const [contacts, users] = await Promise.all([
			this.db.contact.findMany({
				where: { email: { in: emails, mode: "insensitive" } },
				select: { email: true, imageUrl: true },
			}),
			this.db.user.findMany({
				where: { email: { in: emails, mode: "insensitive" } },
				select: { email: true, image: true },
			}),
		]);

		const faces = new Map<string, string>();
		for (const contact of uniqueIdentityIndex(
			contacts,
			(row) => row.email,
		).unique.values()) {
			if (contact.email && contact.imageUrl) {
				faces.set(contact.email.toLowerCase(), contact.imageUrl);
			}
		}
		for (const user of users) {
			if (user.image) faces.set(user.email.toLowerCase(), user.image);
		}

		return faces;
	}

	async setSystemTags(userId: string, messageId: string, tagIds: string[]) {
		await this.requireMember(userId);
		await new AccessService(this.db).assert(userId, "mail", "update");
		if (!validMailSystemTags(tagIds))
			throw new BadRequestException("Invalid system mail tags.");
		const message = await this.db.emailMessage.findFirst({
			where: { id: messageId, AND: [ownMailMessages(userId)] },
			select: { id: true },
		});
		if (!message) throw new NotFoundException("Message not found.");
		return this.db.emailMessage.update({
			where: { id: message.id },
			data: { systemTagIds: [...new Set(tagIds)] },
			select: { id: true, systemTagIds: true },
		});
	}

	private async listContext(input: MailListInput, userId?: string) {
		await this.requireMember(userId);
		const account =
			input.mailboxAccountId && !input.mailboxAccountIds?.length && userId
				? await assertMailboxAccount(
						this.db,
						userId,
						input.mailboxAccountId,
						"read",
					)
				: null;
		const selectedAccounts =
			input.mailboxAccountIds?.length && userId
				? await Promise.all(
						[...new Set(input.mailboxAccountIds)].map((id) =>
							assertMailboxAccount(this.db, userId, id, "read"),
						),
					)
				: [];
		return {
			...input,
			mailboxAccountId: selectedAccounts.length
				? undefined
				: input.mailboxAccountId,
			mailboxes: selectedAccounts.length
				? selectedAccounts.map((item) => ({
						id: item.id,
						ownerId: item.userId,
						legacy: item.legacyDefault
							? {
									userId: item.userId,
									email: item.email,
									provider: item.provider,
								}
							: undefined,
					}))
				: undefined,
			legacyMailbox: account?.legacyDefault
				? {
						userId: account.userId,
						email: account.email,
						provider: account.provider,
					}
				: undefined,
		};
	}

	async threads(input: MailListInput, userId?: string) {
		return listMailThreads(
			this.db,
			await this.listContext(input, userId),
			userId,
		);
	}

	async selection(
		input: MailListInput & { rowIds?: string[]; includePendingItems?: boolean },
		userId: string,
	) {
		const context = await this.listContext(input, userId);
		const { scope, personal, trash, threadFilters, messageFilters } =
			await mailListSelection(this.db, context, userId);
		const aggregate = input.aggregate !== false;
		const messages = await this.db.emailMessage.findMany({
			where: {
				AND: aggregate
					? [scope, personal(trash ? "trash" : "active")]
					: messageFilters,
				thread: threadFilters,
				...(input.rowIds
					? aggregate
						? { threadId: { in: input.rowIds } }
						: { id: { in: input.rowIds } }
					: {}),
			},
			select: { id: true, threadId: true },
			orderBy: { id: "asc" },
			take: 50001,
		});
		if (messages.length > 50000)
			throw new BadRequestException("最多选择 50000 封邮件，请缩小搜索范围。");
		const rowIds = [
			...new Set(
				messages.map((message) => (aggregate ? message.threadId : message.id)),
			),
		];
		if (input.rowIds && rowIds.length !== new Set(input.rowIds).size)
			throw new NotFoundException("邮件列表已变化，请刷新后重新选择。");
		let pendingItems: { threadId: string; version: number | null }[] = [];
		if (input.includePendingItems) {
			const threadIds = [
				...new Set(messages.map((message) => message.threadId)),
			];
			const work = await this.db.mailWork.findMany({
				where: { threadId: { in: threadIds } },
				select: { threadId: true, version: true },
			});
			const versions = new Map(
				work.map((item) => [item.threadId, item.version]),
			);
			pendingItems = threadIds.map((threadId) => ({
				threadId,
				version: versions.get(threadId) ?? null,
			}));
		}
		return {
			rowIds,
			pendingItems,
			messageIds: messages.map((message) => message.id),
			count: rowIds.length,
		};
	}

	async bulkMessageState(
		input: { messageIds: string[]; action: MailStateAction },
		userId: string,
	) {
		return applyUndoableMailState(
			this.db,
			userId,
			input.messageIds,
			input.action,
			true,
		);
	}

	async bulkThreadState(
		input: {
			threadIds: string[];
			action:
				| "read"
				| "unread"
				| "star"
				| "unstar"
				| "trash"
				| "restore"
				| "archive"
				| "unarchive";
		},
		userId?: string,
	): Promise<{ updated: number }> {
		await this.requireMember(userId);
		if (userId)
			await new AccessService(this.db).assert(
				userId,
				"mail",
				input.action === "trash" || input.action === "restore"
					? "delete"
					: "update",
			);
		const threadIds = [...new Set(input.threadIds)];
		const existing = await this.db.emailThread.count({
			where: {
				id: { in: threadIds },
				messages: { some: readableMailMessages(userId) },
			},
		});
		if (existing !== threadIds.length) {
			throw new NotFoundException("One or more email threads were not found.");
		}

		await setPersonalMailState(
			this.db,
			threadIds,
			userId,
			input.action === "read" || input.action === "unread"
				? { isRead: input.action === "read" }
				: input.action === "star" || input.action === "unstar"
					? { starred: input.action === "star" }
					: input.action === "archive" || input.action === "unarchive"
						? { archivedAt: input.action === "archive" ? new Date() : null }
						: { deletedAt: input.action === "trash" ? new Date() : null },
		);

		return { updated: threadIds.length };
	}

	async recipientTimeZone(email: string, userId: string) {
		await this.requireMember(userId);
		const access = new AccessService(this.db);
		const context =
			currentAccess() ??
			(await access.requestContext(userId, "google.recipientTimeZone", false));
		const policy = context?.fieldAccess;
		const can = (key: string) =>
			!policy?.workspaceHidden?.includes(key) &&
			fieldAllowed(policy, "company", key, "read");
		if (!can("timezone")) return null;
		const [companyScope, contactScope] = await Promise.all([
			access.scope(userId, "company"),
			access.scope(userId, "contact"),
		]);
		const exact = { equals: email, mode: "insensitive" as const };
		const companies = await this.db.company.findMany({
			where: {
				AND: [
					companyScope,
					activeCustomerScope(),
					{
						poolState: "PRIVATE",
						OR: [
							...(can("email") ? [{ email: exact }] : []),
							...(can("contact.email")
								? [
										{
											contacts: {
												some: { AND: [contactScope, { email: exact }] },
											},
										},
									]
								: []),
						],
					},
				],
			},
			select: {
				timezone: true,
				countryCode: can("country"),
				country: can("country"),
			},
			take: 2,
		});
		const [company, duplicate] = companies;
		if (!company || duplicate) return null;
		const zone = customerTimeZone(company);
		if (!zone) return null;
		try {
			new Intl.DateTimeFormat("en", { timeZone: zone.timeZone });
			return zone;
		} catch {
			return null;
		}
	}

	async recipientSuggestions(
		input: {
			q?: string;
			limit?: number;
			source?: "contact" | "history" | "user";
			excludeContacts?: boolean;
		},
		userId?: string,
	): Promise<
		{
			email: string;
			name: string | null;
			source: "contact" | "history" | "user";
		}[]
	> {
		await this.requireMember(userId);
		const q = input.q?.trim() ?? "";
		const limit = Math.min(Math.max(input.limit ?? 12, 1), 30);
		const pattern = q || undefined;
		const [contacts, users, messages] = await Promise.all([
			this.db.contact.findMany({
				where: pattern
					? {
							OR: [
								{ email: { contains: pattern, mode: "insensitive" } },
								{ nickname: { contains: pattern, mode: "insensitive" } },
								{ firstName: { contains: pattern, mode: "insensitive" } },
								{ lastName: { contains: pattern, mode: "insensitive" } },
							],
						}
					: {},
				take: limit,
				orderBy: [
					{ lastActivityAt: { sort: "desc", nulls: "last" } },
					{ createdAt: "desc" },
				],
				select: {
					email: true,
					firstName: true,
					lastName: true,
					nickname: true,
				},
			}),
			this.db.user.findMany({
				where: {
					...(input.source === "user"
						? {
								disabledAt: null,
								members: { some: { organizationId: WORKSPACE_ID } },
							}
						: {}),
					...(pattern
						? {
								OR: [
									{ email: { contains: pattern, mode: "insensitive" } },
									{ name: { contains: pattern, mode: "insensitive" } },
								],
							}
						: {}),
				},
				take: limit,
				orderBy: { name: "asc" },
				select: { email: true, name: true },
			}),
			this.db.emailMessage.findMany({
				where: {
					AND: [
						readableMailMessages(userId),
						...(pattern
							? [
									{
										OR: [
											{
												fromEmail: {
													contains: pattern,
													mode: "insensitive" as const,
												},
											},
											{
												fromName: {
													contains: pattern,
													mode: "insensitive" as const,
												},
											},
										],
									},
								]
							: []),
					],
				},
				take: Math.max(limit * 4, 24),
				orderBy: { sentAt: "desc" },
				select: { fromEmail: true, fromName: true, recipients: true },
			}),
		]);

		const suggestions: {
			email: string;
			name: string | null;
			source: "contact" | "history" | "user";
		}[] = [];
		const seen = new Set<string>();
		const add = (
			email: string | null,
			name: string | null,
			source: "contact" | "history" | "user",
		) => {
			if (input.source && input.source !== source) return;
			const normalized = email?.trim().toLowerCase();
			if (!normalized || seen.has(normalized)) return;
			if (
				q &&
				!`${normalized} ${name ?? ""}`.toLowerCase().includes(q.toLowerCase())
			)
				return;
			seen.add(normalized);
			suggestions.push({
				email: normalized,
				name: name?.trim() || null,
				source,
			});
		};

		for (const contact of contacts) {
			add(contact.email, contactDisplayName(contact) || null, "contact");
		}
		for (const user of users) add(user.email, user.name, "user");
		for (const message of messages) {
			add(message.fromEmail, message.fromName, "history");
			for (const recipient of recipientsOf(message.recipients).filter(
				(entry) => entry.kind !== "bcc",
			)) {
				add(recipient.email, recipient.name, "history");
			}
		}

		if (input.source === "history" && input.excludeContacts) {
			const recent = suggestions.slice(0, limit * 4);
			const known = await this.db.contact.findMany({
				where: {
					email: {
						in: recent.map((entry) => entry.email),
						mode: "insensitive",
					},
					company: { is: { poolState: "PRIVATE" } },
				},
				select: { email: true },
			});
			const knownEmails = new Set(
				known.map((entry) => entry.email?.toLowerCase()),
			);
			return recent
				.filter((entry) => !knownEmails.has(entry.email))
				.slice(0, limit);
		}
		return suggestions.slice(0, limit);
	}

	async event(eventId: string, userId?: string) {
		await this.requireMember(userId);
		const event = await this.db.calendarEvent.findUnique({
			where: { id: eventId },
			select: {
				id: true,
				title: true,
				description: true,
				location: true,
				conferenceUrl: true,
				startsAt: true,
				endsAt: true,
				isAllDay: true,
				status: true,
				organizerEmail: true,
				company: { select: { id: true, name: true } },
				contact: { select: { id: true, firstName: true, lastName: true } },
				attendees: {
					orderBy: [{ isOrganizer: "desc" }, { email: "asc" }],
					select: {
						id: true,
						email: true,
						name: true,
						responseStatus: true,
						isOrganizer: true,
						contactId: true,
						contact: { select: { imageUrl: true } },
					},
				},
			},
		});

		if (!event) {
			throw new NotFoundException(`No calendar event with id ${eventId}.`);
		}

		return {
			...event,
			startsAt: event.startsAt.toISOString(),
			endsAt: event.endsAt.toISOString(),
			attendees: event.attendees.map(({ contact, ...attendee }) => ({
				...attendee,
				imageUrl: contact?.imageUrl ?? null,
			})),
		};
	}

	async markThreadRead(
		threadId: string,
		read: boolean,
		userId?: string,
	): Promise<void> {
		await this.requireMember(userId);
		const readable = await this.db.emailThread.findFirst({
			where: { id: threadId, ...readableMailThreads(userId) },
			select: { id: true },
		});
		if (!readable) throw new NotFoundException("Email thread not found.");
		await setPersonalMailState(this.db, [threadId], userId, { isRead: read });
	}

	async toggleThreadStar(
		threadId: string,
		userId?: string,
		desired?: boolean,
	): Promise<boolean> {
		await this.assertThread(threadId, userId);
		const messages = await this.db.emailMessage.findMany({
			where: { threadId, ...readableMailMessages(userId) },
			select: {
				id: true,
				isRead: true,
				starred: true,
				personalStates: {
					where: { userId },
					select: { isRead: true, starred: true, pinned: true },
					take: 1,
				},
			},
		});
		const next =
			desired ??
			!messages.some((message) => personalProjection(message).starred);
		await setPersonalMailState(this.db, [threadId], userId, { starred: next });
		return next;
	}

	async setMessagePinned(messageId: string, pinned: boolean, userId: string) {
		return setPersonalMessagePin(this.db, userId, messageId, pinned);
	}

	async trashThread(threadId: string, userId?: string): Promise<void> {
		await this.assertThread(threadId, userId);
		await setPersonalMailState(this.db, [threadId], userId, {
			deletedAt: new Date(),
		});
	}

	async restoreThread(threadId: string, userId?: string): Promise<void> {
		await this.assertThread(threadId, userId);
		await setPersonalMailState(this.db, [threadId], userId, {
			deletedAt: null,
		});
	}

	async recordOutbound(
		input: {
			messageId: string;
			mailboxAccountId?: string | null;
			senderOwnerId?: string | null;
			fromEmail: string;
			fromName?: string | null;
			to: { email: string; name?: string | null }[];
			cc: { email: string; name?: string | null }[];
			bcc: { email: string; name?: string | null }[];
			subject: string;
			body: string;
			bodyHtml?: string | null;
			sentAt: Date;
			threadId?: string | null;
			inReplyTo?: string | null;
			references?: string | null;
			automaticReply?: boolean;
			attachments?: {
				filename: string;
				mimeType?: string | null;
				size: number;
				content: Buffer;
				contentId?: string | null;
			}[];
		},
		userId: string,
	) {
		await this.requireMember(userId);
		const rfcMessageId = normaliseMessageId(input.messageId);
		if (!rfcMessageId)
			throw new BadRequestException("A valid Message-ID is required.");

		const persist = () =>
			this.db.$transaction(
				async (tx) => {
					await requireWorkspaceRole(tx, userId);
					await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${"customer-pool-organizations"}))`;
					const existing = await tx.emailMessage.findUnique({
						where: { rfcMessageId },
						select: { id: true, threadId: true },
					});
					if (existing) {
						await persistMailReplyReference(tx, existing.id, input.inReplyTo);
						return existing;
					}

					let threadId = input.threadId ?? null;
					if (!threadId && input.inReplyTo) {
						const parent = await tx.emailMessage.findUnique({
							where: { rfcMessageId: normaliseMessageId(input.inReplyTo) },
							select: { threadId: true },
						});
						threadId = parent?.threadId ?? null;
					}

					if (threadId)
						await tx.$queryRaw`SELECT id FROM "emailThread" WHERE id = ${threadId} FOR UPDATE`;
					let existingThread = threadId
						? await tx.emailThread.findUnique({
								where: { id: threadId },
								select: { id: true, companyId: true, contactId: true },
							})
						: null;
					if (threadId && !existingThread) threadId = null;

					const recipients = [
						...input.to.map((entry) => ({ ...entry, kind: "to" })),
						...input.cc.map((entry) => ({ ...entry, kind: "cc" })),
						...input.bcc.map((entry) => ({ ...entry, kind: "bcc" })),
					];
					if (
						existingThread &&
						!existingThread.companyId &&
						!existingThread.contactId
					) {
						const link = await this.outboundLink(recipients, userId, tx);
						if (link.companyId || link.contactId) {
							existingThread = await tx.emailThread.update({
								where: { id: existingThread.id },
								data: link,
								select: { id: true, companyId: true, contactId: true },
							});
						}
					}

					const link = existingThread
						? {
								companyId: existingThread.companyId,
								contactId: existingThread.contactId,
							}
						: await this.outboundLink(recipients, userId, tx);
					const thread = existingThread
						? existingThread
						: await tx.emailThread.create({
								data: {
									rootMessageId: rfcMessageId,
									subject: input.subject.trim() || null,
									companyId: link.companyId,
									contactId: link.contactId,
									firstMessageAt: input.sentAt,
									lastMessageAt: input.sentAt,
									messageCount: 0,
								},
								select: { id: true, companyId: true, contactId: true },
							});
					const message = await tx.emailMessage.create({
						data: {
							threadId: thread.id,
							rfcMessageId,
							originalRfcMessageId: formatHeaderMessageId(input.messageId),
							replyReferences: messageReplyReferences(
								input.references,
								input.inReplyTo,
							),
							inReplyToRfcMessageId: input.inReplyTo
								? normaliseMessageId(input.inReplyTo)
								: null,
							autoResponse: input.automaticReply ?? false,
							syncedByUserId: input.senderOwnerId ?? userId,
							syncs: {
								create: [
									...new Set([userId, input.senderOwnerId ?? userId]),
								].map((ownerId) => ({
									userId: ownerId,
									source: input.mailboxAccountId
										? `crm-smtp:${input.mailboxAccountId}`
										: "crm-smtp",
									mailboxAccountId: input.mailboxAccountId,
									direction: EmailDirection.OUTBOUND,
									mailboxAddress: input.fromEmail.toLowerCase(),
								})),
							},
							direction: EmailDirection.OUTBOUND,
							fromEmail: input.fromEmail.toLowerCase(),
							fromName: input.fromName ?? null,
							recipients,
							subject: input.subject.trim() || null,
							snippet: snippetOf(input.body),
							body: input.body || null,
							bodyHtml: input.bodyHtml ?? null,
							attachments: {
								create: (input.attachments ?? []).map((attachment) => ({
									filename: attachment.filename,
									mimeType: attachment.mimeType ?? null,
									size: attachment.size,
									content: new Uint8Array(attachment.content),
									contentId: attachment.contentId ?? null,
								})),
							},
							sentAt: input.sentAt,
							isRead: true,
						},
						select: { id: true, threadId: true },
					});

					await persistMailReplyReference(tx, message.id, input.inReplyTo);
					const stats = await tx.emailMessage.aggregate({
						where: { threadId: thread.id },
						_count: { _all: true },
						_min: { sentAt: true },
						_max: { sentAt: true },
					});
					const firstMessageAt = stats._min.sentAt ?? input.sentAt;
					const lastMessageAt = stats._max.sentAt ?? input.sentAt;
					await tx.emailThread.update({
						where: { id: thread.id },
						data: {
							messageCount: stats._count._all,
							firstMessageAt,
							lastMessageAt,
							...(input.subject.trim()
								? { subject: input.subject.trim() }
								: {}),
						},
					});
					await tx.activity.upsert({
						where: { emailThreadId: thread.id },
						create: {
							type: ActivityType.EMAIL,
							subject: input.subject.trim() || "(no subject)",
							body: snippetOf(input.body),
							occurredAt: lastMessageAt,
							companyId: thread.companyId,
							contactId: thread.contactId,
							createdById: userId,
							emailThreadId: thread.id,
							meta: { source: "crm-smtp" },
						},
						update: {
							subject: input.subject.trim() || "(no subject)",
							body: snippetOf(input.body),
							occurredAt: lastMessageAt,
							companyId: thread.companyId,
							contactId: thread.contactId,
						},
					});
					await this.stamp.touch(
						{ companyId: thread.companyId, contactId: thread.contactId },
						lastMessageAt,
						tx,
					);
					return message;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		let result: { id: string; threadId: string } | undefined;
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				result = await persist();
				break;
			} catch (error) {
				if (
					!isTransactionWriteConflict(error) &&
					!(
						error instanceof Prisma.PrismaClientKnownRequestError &&
						error.code === "P2002"
					)
				)
					throw error;
				await requireWorkspaceRole(this.db, userId);
				const duplicate = await this.db.emailMessage.findUnique({
					where: { rfcMessageId },
					select: { id: true, threadId: true },
				});
				if (duplicate) {
					result = duplicate;
					break;
				}
				if (!isTransactionWriteConflict(error) || attempt === 2) throw error;
			}
		}
		if (!result) throw new Error("Outbound recording did not complete.");
		if (this.organization)
			await this.organization.applyForOutgoing(
				userId,
				result.id,
				input.mailboxAccountId,
			);
		return result;
	}

	private async outboundLink(
		recipients: { email: string }[],
		userId: string,
		tx: Prisma.TransactionClient,
	): Promise<{ companyId: string | null; contactId: string | null }> {
		const emails = [
			...new Set(
				recipients
					.map((recipient) => recipient.email.trim().toLowerCase())
					.filter(Boolean),
			),
		];
		if (emails.length === 0) return { companyId: null, contactId: null };

		let contacts: {
			id: string;
			email: string | null;
			companyId: string | null;
		}[] = [];
		try {
			const scope = await customerAutomaticMatchingScope(tx, userId);
			contacts = await tx.contact.findMany({
				where: {
					email: { in: emails, mode: "insensitive" },
					...(Object.keys(scope).length ? { company: { is: scope } } : {}),
				},
				select: { id: true, email: true, companyId: true },
			});
		} catch (error) {
			if (!(error instanceof CustomerDuplicateScopeError)) throw error;
		}
		const { unique: byEmail, ambiguous } = uniqueIdentityIndex(
			contacts,
			(contact) => contact.email,
		);
		if (ambiguous.size > 0) return { companyId: null, contactId: null };
		const contact = emails
			.map((email) => byEmail.get(email))
			.find((entry) => entry !== undefined);
		return {
			companyId: contact?.companyId ?? null,
			contactId: contact?.id ?? null,
		};
	}

	async attachment(attachmentId: string, userId?: string) {
		await this.requireMember(userId);
		const row = await this.db.emailAttachment.findFirst({
			where: { id: attachmentId, message: readableMailMessages(userId) },
			select: {
				id: true,
				filename: true,
				mimeType: true,
				size: true,
			},
		});
		if (!row) {
			throw new NotFoundException(`No attachment with id ${attachmentId}.`);
		}
		return {
			id: row.id,
			filename: row.filename,
			mimeType: row.mimeType,
			size: row.size,
		};
	}

	async attachmentContent(
		attachmentId: string,
		userId?: string,
		preview = false,
	) {
		await this.requireMember(userId);
		const row = await this.db.emailAttachment.findFirst({
			where: { id: attachmentId, message: readableMailMessages(userId) },
			select: {
				id: true,
				filename: true,
				mimeType: true,
				size: true,
				content: true,
				contentId: true,
				message: {
					select: {
						syncedByUserId: true,
						syncs: { select: { userId: true, mailboxAccountId: true } },
					},
				},
			},
		});
		if (!row) {
			throw new NotFoundException(`No attachment with id ${attachmentId}.`);
		}
		if (userId) {
			const safeInline =
				preview &&
				!!row.contentId &&
				["image/png", "image/jpeg", "image/gif", "image/webp"].includes(
					row.mimeType ?? "",
				);
			let allowed = false;
			if (
				row.message.syncedByUserId === userId ||
				row.message.syncs.some((sync) => sync.userId === userId)
			) {
				await new AccessService(this.db).assertMailbox(
					userId,
					userId,
					safeInline ? "read" : "download",
				);
				allowed = true;
			}
			for (const sync of row.message.syncs) {
				try {
					if (sync.mailboxAccountId)
						await assertMailboxAccount(
							this.db,
							userId,
							sync.mailboxAccountId,
							safeInline ? "read" : "download",
						);
					else
						await new AccessService(this.db).assertMailbox(
							userId,
							sync.userId,
							safeInline ? "read" : "download",
						);
					allowed = true;
					break;
				} catch {}
			}
			if (!allowed) throw new NotFoundException("没有此附件的访问权限");
		}
		return row;
	}

	async folderCounts(
		userId?: string,
		mailScope: "mine" | "shared" = "mine",
		mailboxAccountId?: string,
	): Promise<
		{
			path: string;
			kind: string;
			name?: string | null;
			total: number;
			unread: number;
		}[]
	> {
		await this.requireMember(userId);
		const account =
			mailboxAccountId && userId
				? await assertMailboxAccount(this.db, userId, mailboxAccountId, "read")
				: null;
		const legacyMailbox = account?.legacyDefault
			? {
					userId: account.userId,
					email: account.email,
					provider: account.provider,
				}
			: undefined;
		const scope = mailListScope(
			userId,
			mailScope,
			mailboxAccountId,
			legacyMailbox,
		);
		const providerCounts = await countMailFolders(
			this.db,
			userId,
			scope,
			mailboxAccountId,
			legacyMailbox,
			mailScope,
		);
		const [trashTotal, trashUnread] = await Promise.all([
			this.db.emailThread.count({
				where: {
					messages: {
						some: { AND: [scope, personalMailWhere(userId, "trash")] },
						none: { AND: [scope, personalMailWhere(userId, "active")] },
					},
				},
			}),
			this.db.emailMessage.count({
				where: {
					AND: [
						scope,
						personalMailWhere(userId, "trash"),
						personalMailWhere(userId, "unread"),
					],
				},
			}),
		]);

		const archived = [
			scope,
			personalMailWhere(userId, "active"),
			personalMailWhere(userId, "archived"),
		];
		const [archiveTotal, archiveUnread] = await Promise.all([
			this.db.emailThread.count({
				where: { messages: { some: { AND: archived } } },
			}),
			this.db.emailMessage.count({
				where: { AND: [...archived, personalMailWhere(userId, "unread")] },
			}),
		]);
		const byPath = new Map<string, (typeof providerCounts)[number]>();
		for (const folder of providerCounts) {
			const existing = byPath.get(folder.path);
			byPath.set(
				folder.path,
				existing
					? {
							...existing,
							total: existing.total + folder.total,
							unread: existing.unread + folder.unread,
						}
					: folder,
			);
		}
		return [
			...byPath.values(),
			{
				path: "crm-archive",
				kind: "CRM",
				name: null,
				total: archiveTotal,
				unread: archiveUnread,
			},
			{
				path: "crm-trash",
				kind: "CRM",
				name: null,
				total: trashTotal,
				unread: trashUnread,
			},
		];
	}

	async relinkUnmatched(
		limit = 200,
		ownerId?: string | null,
	): Promise<{ relinked: number; scanned: number }> {
		await this.requireMember(ownerId ?? undefined);
		const identity = await this.match.internalIdentity();

		const rows = await this.db.emailThread.findMany({
			where: {
				companyId: null,
				contactId: null,
				messages: { some: ownMailMessages(ownerId) },
			},
			take: limit,
			select: {
				id: true,
				subject: true,
				lastMessageAt: true,
				messages: {
					where: ownMailMessages(ownerId),
					orderBy: { sentAt: "desc" },
					take: 1,
					select: {
						fromEmail: true,
						fromName: true,
						body: true,
						sentAt: true,
					},
				},
			},
		});

		let relinked = 0;
		for (const row of rows) {
			const participants: Participant[] = row.messages.map((message) => ({
				email: message.fromEmail,
				name: message.fromName ?? null,
			}));
			const external = participants.filter(
				(person) => !identity.addresses.has(person.email),
			);
			if (external.length === 0) continue;

			const contacts = await this.db.contact.findMany({
				where: {
					email: {
						in: external.map((person) => person.email),
						mode: "insensitive",
					},
				},
				select: { id: true, companyId: true, email: true },
			});
			const candidates = uniqueIdentityIndex(
				contacts,
				(contact) => contact.email,
			);
			if (candidates.ambiguous.size > 0) continue;
			const contact = external
				.map((person) => candidates.unique.get(person.email.toLowerCase()))
				.find(Boolean);
			if (!contact) continue;

			await this.db.emailThread.update({
				where: { id: row.id },
				data: {
					companyId: contact.companyId,
					contactId: contact.id,
				},
			});
			await this.db.activity.upsert({
				where: { emailThreadId: row.id },
				create: {
					type: ActivityType.EMAIL,
					subject: row.subject ?? "(no subject)",
					body: (row.messages[0]?.body ?? "").slice(0, 200) || null,
					occurredAt: row.lastMessageAt,
					companyId: contact.companyId,
					contactId: contact.id,
					createdById: ownerId ?? (await this.firstUserId()),
					emailThreadId: row.id,
					meta: { synced: true, source: "zoho-imap" },
				},
				update: {
					companyId: contact.companyId,
					contactId: contact.id,
				},
			});
			relinked += 1;
		}

		return { relinked, scanned: rows.length };
	}

	async correspondence(
		input: { email: string; page: number; attachmentsOnly: boolean },
		userId: string,
	) {
		await this.requireMember(userId);
		await new AccessService(this.db).assert(userId, "mail", "read");
		const email = input.email.trim().toLowerCase();
		const where: Prisma.EmailMessageWhereInput = {
			AND: [
				readableMailMessages(userId),
				{
					OR: [
						{ fromEmail: { equals: email, mode: "insensitive" } },
						{ recipients: { array_contains: [{ email }] } },
					],
				},
				personalMailWhere(userId, "active"),
				...(input.attachmentsOnly ? [{ attachments: { some: {} } }] : []),
			],
		};
		const [total, messages] = await Promise.all([
			this.db.emailMessage.count({ where }),
			this.db.emailMessage.findMany({
				where,
				orderBy: [{ sentAt: "desc" }, { id: "desc" }],
				skip: input.page * 20,
				take: 20,
				select: {
					id: true,
					threadId: true,
					subject: true,
					snippet: true,
					sentAt: true,
					fromEmail: true,
					fromName: true,
					attachments: { select: { id: true, filename: true, size: true } },
				},
			}),
		]);
		return { total, messages };
	}

	private async firstUserId(): Promise<string> {
		const user = await this.db.user.findFirst({
			select: { id: true },
			orderBy: { createdAt: "asc" },
		});
		return user?.id ?? "system";
	}

	private async requireMember(userId?: string): Promise<void> {
		if (!userId)
			throw new ForbiddenException("A mailbox identity is required.");
		await requireWorkspaceRole(this.db, userId);
	}

	private async assertThread(threadId: string, userId?: string): Promise<void> {
		await this.requireMember(userId);
		const exists = await this.db.emailThread.findFirst({
			where: { id: threadId, messages: { some: readableMailMessages(userId) } },
			select: { id: true },
		});
		if (!exists) {
			throw new NotFoundException(`No email thread with id ${threadId}.`);
		}
	}
}
