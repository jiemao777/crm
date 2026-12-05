import type { Db } from "@crm/db";
import { departmentOwnerIds } from "@crm/db/access-departments";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { currentAccess, withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import { mailDeliverySnapshotSchema } from "../mail/mail-delivery";
import {
	failedAttemptDetail,
	listFailedAttempts,
} from "../mail/mail-failed-attempts";
import {
	listMailThreads,
	type MailListInput,
	mailListSelection,
} from "../mail/mail-list";
import { recentMailSince } from "../mail/mail-recent-window";
import { ConversationService } from "./conversation.service";
import { assertMailDraftSourceReadable } from "./mail-draft-access";
import { assertMailDraftAttachmentSources } from "./mail-draft-attachment-access";

@Injectable()
export class MailSubordinatesService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
		@Inject(ConversationService)
		private readonly conversations: ConversationService,
	) {}

	async members(userId: string) {
		const [readable, downloadable] = await Promise.all([
			this.access.subordinateMailOwners(userId, "read"),
			this.access.subordinateMailOwners(userId, "download"),
		]);
		const download = new Set(downloadable.map((member) => member.id));
		return {
			departments: readable.length ? await this.departments(userId) : [],
			members: readable.map((member) => ({
				...member,
				canDownload: download.has(member.id),
			})),
		};
	}

	private async departments(userId: string) {
		const effective = await this.access.effective(userId);
		const nodes = await this.db.accessTeam.findMany({
			select: { id: true, name: true, parentId: true },
		});
		const selected = new Set(effective.managedTeamIds);
		for (let depth = 0; depth < 8; depth++) {
			const size = selected.size;
			for (const node of nodes)
				if (node.parentId && selected.has(node.parentId)) selected.add(node.id);
			if (size === selected.size) break;
		}
		return nodes.filter((node) => selected.has(node.id));
	}

	private async asOwner<T>(
		userId: string,
		ownerId: string,
		operation: () => Promise<T>,
	) {
		await this.access.assertSubordinateMailbox(userId, ownerId, "read");
		return this.asOwners([ownerId], operation);
	}

	private async asOwners<T>(ownerIds: string[], operation: () => Promise<T>) {
		const inherited = currentAccess();
		if (!inherited) throw new ForbiddenException("没有查看该下属邮件的权限");
		const messages = {
			OR: ownerIds.map((ownerId) => ownMailMessages(ownerId)),
		};
		const accounts = { userId: { in: ownerIds }, user: { disabledAt: null } };
		const blocked = { id: { in: [] } };
		return withAccess(
			{
				...inherited,
				scopes: {
					...inherited.scopes,
					EmailMessage: messages,
					EmailThread: { messages: { some: messages } },
					EmailAttachment: { message: { is: messages } },
					EmailMessageSync: {
						userId: { in: ownerIds },
						message: { is: messages },
					},
					MailPersonalState: {
						userId: { in: ownerIds },
						message: { is: messages },
					},
					MailLabel: { userId: { in: ownerIds } },
					MailLabelMessage: {
						userId: { in: ownerIds },
						message: { is: messages },
					},
					EmailSendAttempt: { userId: { in: ownerIds } },
					EmailSendAttemptAttachment: {
						attempt: { is: { userId: { in: ownerIds } } },
					},
					ZohoMailbox: accounts,
					ZohoMailboxFolder: { mailbox: { is: accounts } },
					MailboxAccount: accounts,
					MailboxAlias: { mailboxAccount: { is: accounts } },
					MailboxAccountFolder: { mailboxAccount: { is: accounts } },
					MailWork: { thread: { is: { messages: { some: messages } } } },
				},
				writeScopes: {
					...inherited.writeScopes,
					EmailMessage: blocked,
					EmailThread: blocked,
					EmailAttachment: blocked,
					EmailMessageSync: blocked,
					MailPersonalState: blocked,
					MailLabel: blocked,
					MailLabelMessage: { labelId: { in: [] } },
					EmailSendAttempt: blocked,
					EmailSendAttemptAttachment: blocked,
					ZohoMailbox: blocked,
					ZohoMailboxFolder: blocked,
					MailboxAccount: blocked,
					MailboxAlias: blocked,
					MailboxAccountFolder: blocked,
					MailWork: { threadId: { in: [] } },
				},
			},
			operation,
		);
	}

	private async ownerIds(
		userId: string,
		input: { subordinateId?: string; departmentId?: string },
	) {
		let owners = (await this.access.subordinateMailOwners(userId, "read")).map(
			(owner) => owner.id,
		);
		if (input.subordinateId) {
			if (!owners.includes(input.subordinateId))
				throw new ForbiddenException("没有查看该下属邮件的权限");
			owners = [input.subordinateId];
		}
		if (input.departmentId) {
			if (
				!(await this.departments(userId)).some(
					(department) => department.id === input.departmentId,
				)
			)
				throw new ForbiddenException("没有查看该部门邮件的权限");
			const departmentOwners = new Set(
				await departmentOwnerIds(this.db, [input.departmentId], true),
			);
			owners = owners.filter((owner) => departmentOwners.has(owner));
		}
		return owners;
	}

	async accounts(
		userId: string,
		input: { subordinateId?: string; departmentId?: string },
	) {
		const owners = await this.ownerIds(userId, input);
		if (!owners.length) return [];
		return this.asOwners(owners, () =>
			this.db.mailboxAccount.findMany({
				where: { userId: { in: owners }, user: { disabledAt: null } },
				select: { id: true, email: true, userId: true },
				orderBy: [{ userId: "asc" }, { email: "asc" }],
			}),
		);
	}

	async labels(
		userId: string,
		input: {
			subordinateId?: string;
			departmentId?: string;
			mailboxAccountIds?: string[];
		},
	) {
		let owners = await this.ownerIds(userId, input);
		if (input.mailboxAccountIds?.length) {
			const ids = [...new Set(input.mailboxAccountIds)];
			const accounts = (await this.accounts(userId, input)).filter((account) =>
				ids.includes(account.id),
			);
			if (accounts.length !== ids.length)
				throw new NotFoundException(
					"Mailbox account not found in the selected subordinate scope.",
				);
			owners = [...new Set(accounts.map((account) => account.userId))];
		}
		if (!owners.length) return [];
		return this.asOwners(owners, () =>
			this.db.mailLabel.findMany({
				where: { userId: { in: owners } },
				select: { id: true, name: true, userId: true },
				orderBy: [{ userId: "asc" }, { name: "asc" }],
			}),
		);
	}

	async folders(
		userId: string,
		input: {
			subordinateId?: string;
			departmentId?: string;
			mailboxAccountIds?: string[];
		},
	) {
		const owners = await this.ownerIds(userId, input);
		if (!owners.length) return [];
		return this.asOwners(owners, async () => {
			const ids = [...new Set(input.mailboxAccountIds ?? [])];
			const selected = ids.length
				? await this.db.mailboxAccount.findMany({
						where: { id: { in: ids }, userId: { in: owners } },
						select: {
							id: true,
							userId: true,
							provider: true,
							legacyDefault: true,
						},
					})
				: [];
			if (selected.length !== ids.length)
				throw new NotFoundException(
					"Mailbox account not found in the selected subordinate scope.",
				);
			const [modern, legacy] = await Promise.all([
				this.db.mailboxAccountFolder.findMany({
					where: {
						mailboxAccount: { userId: { in: owners } },
						...(ids.length ? { mailboxAccountId: { in: ids } } : {}),
					},
					select: { path: true, kind: true },
					orderBy: { path: "asc" },
				}),
				this.db.zohoMailboxFolder.findMany({
					where: {
						mailbox: {
							userId: { in: owners },
							...(ids.length
								? {
										OR: [
											{ account: { is: { id: { in: ids } } } },
											{
												account: null,
												userId: {
													in: selected
														.filter(
															(account) =>
																account.legacyDefault &&
																account.provider === "ZOHO",
														)
														.map((account) => account.userId),
												},
											},
										],
									}
								: {}),
						},
					},
					select: { path: true, kind: true },
					orderBy: { path: "asc" },
				}),
			]);
			return [
				...new Set(
					[...modern, ...legacy]
						.filter((folder) => folder.kind === "OTHER")
						.map((folder) => folder.path),
				),
			].map((path) => ({ value: path, label: path }));
		});
	}

	private async withThreadInput<T>(
		userId: string,
		input: MailListInput & {
			subordinateId?: string;
			departmentId?: string;
			recentDays?: number;
			recentTimeZone?: string;
		},
		operation: (input: MailListInput, owners: string[]) => Promise<T>,
	) {
		const owners = await this.ownerIds(userId, input);
		const recentSince = input.recentDays
			? recentMailSince(input.recentDays, input.recentTimeZone).toISOString()
			: undefined;
		return this.asOwners(owners, async () => {
			const ids = [...new Set(input.mailboxAccountIds ?? [])];
			const accounts = ids.length
				? await this.db.mailboxAccount.findMany({
						where: {
							id: { in: ids },
							userId: { in: owners },
							user: { disabledAt: null },
						},
						select: {
							id: true,
							email: true,
							userId: true,
							provider: true,
							legacyDefault: true,
						},
					})
				: [];
			if (accounts.length !== ids.length)
				throw new NotFoundException(
					"Mailbox account not found in the selected subordinate scope.",
				);
			return operation(
				{
					...input,
					mailboxAccountId: undefined,
					mailboxAccountIds: undefined,
					mailboxes: accounts.length
						? accounts.map((account) => ({
								id: account.id,
								ownerId: account.userId,
								legacy: account.legacyDefault
									? {
											userId: account.userId,
											email: account.email,
											provider: account.provider,
										}
									: undefined,
							}))
						: undefined,
					...(recentSince
						? {
								after:
									input.after && new Date(input.after) > new Date(recentSince)
										? input.after
										: recentSince,
							}
						: {}),
					mailOwnerIds: accounts.length
						? [...new Set(accounts.map((account) => account.userId))]
						: owners,
					readState: "all",
					unreadOnly: false,
					scope: "mine",
					state: "active",
				},
				owners,
			);
		});
	}

	async threads(
		userId: string,
		input: MailListInput & {
			subordinateId?: string;
			departmentId?: string;
			recentDays?: number;
			recentTimeZone?: string;
		},
	) {
		return this.withThreadInput(userId, input, (selected) =>
			listMailThreads(this.db, selected, userId),
		);
	}

	async groups(
		userId: string,
		input: MailListInput & {
			subordinateId?: string;
			departmentId?: string;
			recentDays?: number;
			recentTimeZone?: string;
		},
	) {
		return this.withThreadInput(userId, input, async (selected, owners) => {
			const groups: {
				subordinateId: string;
				messageCount: number;
				threadCount: number;
				mailboxAccountIds?: string[];
			}[] = [];
			for (let index = 0; index < owners.length; index += 8) {
				groups.push(
					...(await Promise.all(
						owners.slice(index, index + 8).map(async (ownerId) => {
							const selection = await mailListSelection(
								this.db,
								{ ...selected, cursor: undefined, mailOwnerIds: [ownerId] },
								userId,
							);
							const messageWhere = {
								AND: selection.messageFilters,
								thread: selection.threadFilters,
							};
							const threadWhere = {
								AND: [
									selection.threadFilters,
									{
										messages: {
											some: {
												AND: [selection.scope, selection.personal("active")],
											},
										},
									},
								],
							};
							const [messageCount, threadCount] = await Promise.all([
								this.db.emailMessage.count({ where: messageWhere }),
								this.db.emailThread.count({ where: threadWhere }),
							]);
							return {
								subordinateId: ownerId,
								messageCount,
								threadCount,
								mailboxAccountIds: selected.mailboxes
									?.filter((box) => box.ownerId === ownerId)
									.map((box) => box.id),
							};
						}),
					)),
				);
			}
			return { groups };
		});
	}

	async failures(
		userId: string,
		input: MailListInput & {
			subordinateId?: string;
			departmentId?: string;
			recentDays?: number;
			recentTimeZone?: string;
		},
	) {
		const owners = await this.ownerIds(userId, input);
		return this.asOwners(owners, () =>
			listFailedAttempts(this.db, owners, input),
		);
	}

	async failure(userId: string, subordinateId: string, attemptId: string) {
		return this.asOwner(userId, subordinateId, () =>
			failedAttemptDetail(this.db, subordinateId, attemptId),
		);
	}

	async failureAttachment(
		userId: string,
		subordinateId: string,
		attemptId: string,
		attachmentId: string,
	): Promise<{
		filename: string;
		mimeType: string | null;
		content: Uint8Array;
		size: number;
	}> {
		if (!currentAccess()) {
			const context = await this.access.requestContext(
				userId,
				"mailSubordinates.failure",
				false,
			);
			if (!context) throw new ForbiddenException("没有查看该下属邮件的权限");
			return withAccess(context, () =>
				this.failureAttachment(userId, subordinateId, attemptId, attachmentId),
			);
		}
		await this.access.assertSubordinateMailbox(
			userId,
			subordinateId,
			"download",
		);
		return this.asOwner(userId, subordinateId, async () => {
			const row = await this.db.emailSendAttemptAttachment.findFirst({
				where: {
					id: attachmentId,
					attemptId,
					attempt: { userId: subordinateId, outcome: "REJECTED" },
				},
				include: { attempt: { select: { snapshot: true } } },
			});
			if (!row) throw new NotFoundException("没有此附件的访问权限");
			const snapshot = mailDeliverySnapshotSchema.parse(row.attempt.snapshot);
			if ((snapshot.senderOwnerId ?? subordinateId) !== subordinateId)
				throw new NotFoundException("没有此附件的访问权限");
			if (
				snapshot.senderAccountId &&
				!(await this.db.mailboxAccount.findFirst({
					where: {
						id: snapshot.senderAccountId,
						userId: subordinateId,
						user: { disabledAt: null },
					},
					select: { id: true },
				}))
			)
				throw new NotFoundException("没有此附件的访问权限");
			await assertMailDraftSourceReadable(
				this.db,
				subordinateId,
				snapshot,
				true,
			);
			await assertMailDraftAttachmentSources(this.db, subordinateId, {
				...snapshot,
				attachments: [row],
			});
			if (row.size !== row.content.byteLength)
				throw new NotFoundException("附件快照不完整");
			return {
				filename: row.filename,
				mimeType: row.mimeType,
				content: row.content,
				size: row.size,
			};
		});
	}

	async thread(userId: string, subordinateId: string, threadId: string) {
		const thread = await this.asOwner(userId, subordinateId, () =>
			this.conversations.thread(threadId, subordinateId),
		);
		const downloadable = await this.access.subordinateMailOwners(
			userId,
			"download",
		);
		return {
			...thread,
			canManage: false,
			canReply: false,
			canDownload: downloadable.some((owner) => owner.id === subordinateId),
		};
	}

	async attachmentContent(
		userId: string,
		subordinateId: string,
		attachmentId: string,
		preview: boolean,
	) {
		await this.access.assertSubordinateMailbox(
			userId,
			subordinateId,
			preview ? "read" : "download",
		);
		const row = await this.db.emailAttachment.findFirst({
			where: { id: attachmentId, message: ownMailMessages(subordinateId) },
			select: {
				id: true,
				filename: true,
				mimeType: true,
				size: true,
				content: true,
				contentId: true,
			},
		});
		if (!row) throw new NotFoundException("没有此附件的访问权限");
		if (
			preview &&
			!(
				!!row.contentId &&
				["image/png", "image/jpeg", "image/gif", "image/webp"].includes(
					row.mimeType ?? "",
				)
			)
		)
			await this.access.assertSubordinateMailbox(
				userId,
				subordinateId,
				"download",
			);
		return row;
	}
}
