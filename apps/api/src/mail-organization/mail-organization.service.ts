import type { Db, Prisma } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import {
	BadRequestException,
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import { personalProjection } from "../mail/mail-personal-state";
import {
	type deleteMailOrganizationInput,
	type MailAction,
	mailActionsSchema,
	mailConditionsSchema,
	type OrganizationSearch,
	type organizeMailInput,
	type reportMailSpamInput,
	type saveMailBlacklistInput,
	type saveMailFolderInput,
	type saveMailLabelInput,
	type saveMailRuleInput,
} from "./mail-organization.contracts";
import {
	organizationScopeWhere,
	organizationSearchSql,
} from "./mail-organization-filters";
import {
	actionPatch,
	blacklistMatches,
	descendantFolderIds,
	normalizeBlacklist,
	recipientEmails,
	ruleMatches,
} from "./mail-rule-engine";

@Injectable()
export class MailOrganizationService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}
	async list(userId: string) {
		await this.access.assert(userId, "mail", "read");
		const [folders, labels, rules, blacklist, accounts] = await Promise.all([
			this.db.mailFolder.findMany({
				where: { userId },
				orderBy: [{ name: "asc" }, { id: "asc" }],
				take: 500,
			}),
			this.db.mailLabel.findMany({
				where: { userId },
				orderBy: { name: "asc" },
				take: 200,
			}),
			this.db.mailRule.findMany({
				where: { userId },
				orderBy: [{ priority: "asc" }, { id: "asc" }],
				take: 200,
			}),
			this.db.mailBlacklist.findMany({
				where: { userId },
				orderBy: { value: "asc" },
				take: 2000,
			}),
			this.db.mailboxAccount.findMany({
				where: { userId },
				select: { id: true, email: true, label: true, enabled: true },
				orderBy: { createdAt: "asc" },
				take: 100,
			}),
		]);
		return { folders, labels, rules, blacklist, accounts };
	}
	private async lock(tx: Prisma.TransactionClient, userId: string) {
		await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR UPDATE`;
	}
	private async account(
		tx: Prisma.TransactionClient,
		userId: string,
		mailboxAccountId: string | null | undefined,
	) {
		if (
			mailboxAccountId &&
			!(await tx.mailboxAccount.findFirst({
				where: { id: mailboxAccountId, userId },
			}))
		)
			throw new NotFoundException("Mailbox account not found.");
	}
	private conflict(count: number) {
		if (!count)
			throw new ConflictException(
				"This setting changed. Refresh and try again.",
			);
	}
	async saveFolder(userId: string, input: z.infer<typeof saveMailFolderInput>) {
		await this.access.assert(userId, "mail", "update");
		return this.db.$transaction(async (tx) => {
			await this.lock(tx, userId);
			await this.account(tx, userId, input.mailboxAccountId);
			const folders = await tx.mailFolder.findMany({
				where: { userId },
				take: 501,
			});
			const before = folders.find((folder) => folder.id === input.id);
			if (input.id && !before) throw new NotFoundException("Folder not found.");
			if (!input.id && folders.length >= 500)
				throw new BadRequestException("You can create up to 500 folders.");
			if (input.parentId) {
				const parent = folders.find((folder) => folder.id === input.parentId);
				if (!parent) throw new NotFoundException("Parent folder not found.");
				if (
					input.id &&
					descendantFolderIds(folders, input.id).includes(input.parentId)
				)
					throw new BadRequestException(
						"A folder cannot be inside itself or its children.",
					);
				if (
					parent.mailboxAccountId &&
					parent.mailboxAccountId !== input.mailboxAccountId
				)
					throw new BadRequestException(
						"A subfolder must use its parent's mailbox account.",
					);
			}
			const data = {
				name: input.name,
				parentId: input.parentId,
				mailboxAccountId: input.mailboxAccountId,
			};
			if (input.id && input.mailboxAccountId) {
				const children = new Set(descendantFolderIds(folders, input.id));
				if (
					folders.some(
						(folder) =>
							folder.id !== input.id &&
							children.has(folder.id) &&
							folder.mailboxAccountId !== input.mailboxAccountId,
					)
				)
					throw new BadRequestException(
						"Subfolders must use the same mailbox account.",
					);
			}
			if (!before) return tx.mailFolder.create({ data: { userId, ...data } });
			this.conflict(
				(
					await tx.mailFolder.updateMany({
						where: { id: before.id, userId, version: input.version },
						data: { ...data, version: { increment: 1 } },
					})
				).count,
			);
			return tx.mailFolder.findFirstOrThrow({
				where: { id: before.id, userId },
			});
		});
	}
	async saveLabel(userId: string, input: z.infer<typeof saveMailLabelInput>) {
		await this.access.assert(userId, "mail", "update");
		return this.db.$transaction(async (tx) => {
			await this.lock(tx, userId);
			const before = input.id
				? await tx.mailLabel.findFirst({ where: { id: input.id, userId } })
				: null;
			if (input.id && !before) throw new NotFoundException("Label not found.");
			if (!before && (await tx.mailLabel.count({ where: { userId } })) >= 200)
				throw new BadRequestException("You can create up to 200 labels.");
			const data = { name: input.name, color: input.color };
			if (!before) return tx.mailLabel.create({ data: { userId, ...data } });
			this.conflict(
				(
					await tx.mailLabel.updateMany({
						where: { id: before.id, userId, version: input.version },
						data: { ...data, version: { increment: 1 } },
					})
				).count,
			);
			return tx.mailLabel.findFirstOrThrow({
				where: { id: before.id, userId },
			});
		});
	}
	private async references(
		tx: Prisma.TransactionClient,
		userId: string,
		actions: MailAction[],
	) {
		const folderIds = actions.flatMap((action) =>
			action.type === "folder" ? [action.folderId] : [],
		);
		const labelIds = actions.flatMap((action) =>
			action.type === "label" ? [action.labelId] : [],
		);
		const [folders, labels] = await Promise.all([
			tx.mailFolder.findMany({ where: { id: { in: folderIds }, userId } }),
			tx.mailLabel.findMany({ where: { id: { in: labelIds }, userId } }),
		]);
		if (
			folders.length !== new Set(folderIds).size ||
			labels.length !== new Set(labelIds).size
		)
			throw new NotFoundException("A folder or label no longer exists.");
		return { folders, labels };
	}
	async saveRule(userId: string, input: z.infer<typeof saveMailRuleInput>) {
		await this.access.assert(userId, "mail", "update");
		return this.db.$transaction(async (tx) => {
			await this.lock(tx, userId);
			await this.account(tx, userId, input.mailboxAccountId);
			const { folders } = await this.references(tx, userId, input.actions);
			if (
				folders.some(
					(folder) =>
						folder.mailboxAccountId &&
						folder.mailboxAccountId !== input.mailboxAccountId,
				)
			)
				throw new BadRequestException(
					"A rule must use the destination folder's mailbox account.",
				);
			const before = input.id
				? await tx.mailRule.findFirst({ where: { id: input.id, userId } })
				: null;
			if (input.id && !before) throw new NotFoundException("Rule not found.");
			if (!before && (await tx.mailRule.count({ where: { userId } })) >= 200)
				throw new BadRequestException("You can create up to 200 rules.");
			const { id: _id, version: _version, ...data } = input;
			if (!before) return tx.mailRule.create({ data: { userId, ...data } });
			this.conflict(
				(
					await tx.mailRule.updateMany({
						where: { id: before.id, userId, version: input.version },
						data: { ...data, version: { increment: 1 } },
					})
				).count,
			);
			return tx.mailRule.findFirstOrThrow({ where: { id: before.id, userId } });
		});
	}
	async saveBlacklist(
		userId: string,
		input: z.infer<typeof saveMailBlacklistInput>,
	) {
		await this.access.assert(userId, "mail", "update");
		const value = normalizeBlacklist(input.kind, input.value);
		if (!value)
			throw new BadRequestException("Enter a valid email address or domain.");
		return this.db.$transaction(async (tx) => {
			await this.lock(tx, userId);
			await this.account(tx, userId, input.mailboxAccountId);
			const before = input.id
				? await tx.mailBlacklist.findFirst({ where: { id: input.id, userId } })
				: null;
			if (input.id && !before)
				throw new NotFoundException("Blacklist entry not found.");
			if (
				!before &&
				(await tx.mailBlacklist.count({ where: { userId } })) >= 2000
			)
				throw new BadRequestException(
					"You can create up to 2000 blacklist entries.",
				);
			const data = {
				kind: input.kind,
				value,
				mailboxAccountId: input.mailboxAccountId,
			};
			if (!before)
				return tx.mailBlacklist.create({ data: { userId, ...data } });
			this.conflict(
				(
					await tx.mailBlacklist.updateMany({
						where: { id: before.id, userId, version: input.version },
						data: { ...data, version: { increment: 1 } },
					})
				).count,
			);
			return tx.mailBlacklist.findFirstOrThrow({
				where: { id: before.id, userId },
			});
		});
	}
	async remove(
		userId: string,
		input: z.infer<typeof deleteMailOrganizationInput>,
	) {
		await this.access.assert(userId, "mail", "update");
		return this.db.$transaction(async (tx) => {
			await this.lock(tx, userId);
			const where = { id: input.id, userId, version: input.version };
			const result =
				input.kind === "folder"
					? await tx.mailFolder.deleteMany({ where })
					: input.kind === "label"
						? await tx.mailLabel.deleteMany({ where })
						: input.kind === "rule"
							? await tx.mailRule.deleteMany({ where })
							: await tx.mailBlacklist.deleteMany({ where });
			this.conflict(result.count);
			return { removed: true };
		});
	}
	async organize(userId: string, input: z.infer<typeof organizeMailInput>) {
		await this.access.assert(userId, "mail", "update");
		return this.db.$transaction(async (tx) => {
			await this.lock(tx, userId);
			const messageIds = [...new Set(input.messageIds)];
			const rows = await tx.emailMessage.findMany({
				where: { id: { in: messageIds }, AND: [readableMailMessages(userId)] },
				select: { id: true, isRead: true, starred: true, deletedAt: true },
			});
			if (rows.length !== messageIds.length)
				throw new NotFoundException("A message is not accessible.");
			const references = await this.references(tx, userId, [
				...(input.folderId
					? [{ type: "folder" as const, folderId: input.folderId }]
					: []),
				...[...new Set([...input.addLabelIds, ...input.removeLabelIds])].map(
					(labelId) => ({ type: "label" as const, labelId }),
				),
			]);
			const folderAccount = references.folders[0]?.mailboxAccountId;
			if (
				folderAccount &&
				(await tx.emailMessage.count({
					where: {
						id: { in: messageIds },
						AND: [readableMailMessages(userId)],
						syncs: { some: { userId, mailboxAccountId: folderAccount } },
					},
				})) !== messageIds.length
			)
				throw new BadRequestException(
					"These messages are outside the folder's mailbox account.",
				);
			await tx.mailPersonalState.createMany({
				data: rows.map((row) => ({
					userId,
					messageId: row.id,
					isRead: row.isRead,
					starred: row.starred,
					deletedAt: row.deletedAt,
				})),
				skipDuplicates: true,
			});
			if (input.folderId !== undefined)
				await tx.mailPersonalState.updateMany({
					where: { userId, messageId: { in: messageIds } },
					data: { folderId: input.folderId },
				});
			if (input.removeLabelIds.length)
				await tx.mailLabelMessage.deleteMany({
					where: {
						userId,
						messageId: { in: messageIds },
						labelId: { in: input.removeLabelIds },
					},
				});
			if (input.addLabelIds.length)
				await tx.mailLabelMessage.createMany({
					data: messageIds.flatMap((messageId) =>
						input.addLabelIds.map((labelId) => ({
							userId,
							messageId,
							labelId,
						})),
					),
					skipDuplicates: true,
				});
			return { updated: rows.length };
		});
	}
	async reportSpam(userId: string, input: z.infer<typeof reportMailSpamInput>) {
		await this.access.assert(userId, "mail", "update");
		return this.db.$transaction(async (tx) => {
			await this.lock(tx, userId);
			const messageIds = [...new Set(input.messageIds)];
			const rows = await tx.emailMessage.findMany({
				where: { id: { in: messageIds }, AND: [readableMailMessages(userId)] },
				select: {
					id: true,
					fromEmail: true,
					isRead: true,
					starred: true,
					deletedAt: true,
				},
			});
			if (rows.length !== messageIds.length)
				throw new NotFoundException("A message is not accessible.");
			const blockedAddresses = input.blockSender
				? [
						...new Set(
							rows.map((row) => {
								const address = normalizeBlacklist("ADDRESS", row.fromEmail);
								if (!address)
									throw new BadRequestException(
										"The selected message has an invalid sender address.",
									);
								return address;
							}),
						),
					]
				: [];
			if (blockedAddresses.length) {
				const existing = await tx.mailBlacklist.findMany({
					where: { userId, kind: "ADDRESS", value: { in: blockedAddresses } },
					select: { value: true },
				});
				if (
					(await tx.mailBlacklist.count({ where: { userId } })) +
						blockedAddresses.length -
						existing.length >
					2000
				)
					throw new BadRequestException(
						"You can create up to 2000 blacklist entries.",
					);
				await tx.mailBlacklist.createMany({
					data: blockedAddresses.map((value) => ({
						userId,
						kind: "ADDRESS",
						value,
						mailboxAccountId: null,
					})),
					skipDuplicates: true,
				});
				await tx.mailBlacklist.updateMany({
					where: {
						userId,
						kind: "ADDRESS",
						value: { in: blockedAddresses },
						mailboxAccountId: { not: null },
					},
					data: { mailboxAccountId: null, version: { increment: 1 } },
				});
			}
			await tx.mailPersonalState.createMany({
				data: rows.map((row) => ({
					userId,
					messageId: row.id,
					isRead: row.isRead,
					starred: row.starred,
					deletedAt: row.deletedAt,
				})),
				skipDuplicates: true,
			});
			await tx.mailPersonalState.updateMany({
				where: { userId, messageId: { in: messageIds } },
				data: { deletedAt: new Date(), notificationsMuted: true },
			});
			return { reportedCount: rows.length, blockedAddresses };
		});
	}
	async search(userId: string, input: OrganizationSearch) {
		await this.access.assert(userId, "mail", "read");
		const folders = input.folderId
			? await this.db.mailFolder.findMany({
					where: { userId },
					select: { id: true, parentId: true },
					take: 500,
				})
			: [];
		if (
			input.folderId &&
			!folders.some((folder) => folder.id === input.folderId)
		)
			throw new NotFoundException("Folder not found.");
		const folderIds = input.folderId
			? input.includeSubfolders
				? descendantFolderIds(folders, input.folderId)
				: [input.folderId]
			: [];
		const matches: { id: string; sentAt: Date }[] = [];
		let cursor = input.cursor
			? { id: input.cursor.id, sentAt: new Date(input.cursor.sentAt) }
			: undefined;
		while (matches.length <= input.limit) {
			const candidates = await this.db.emailMessage.findMany({
				where: {
					AND: [
						organizationScopeWhere(userId, input, folderIds),
						...(cursor
							? [
									{
										OR: [
											{ sentAt: { lt: cursor.sentAt } },
											{ sentAt: cursor.sentAt, id: { lt: cursor.id } },
										],
									},
								]
							: []),
					],
				},
				select: { id: true, sentAt: true },
				orderBy: [{ sentAt: "desc" }, { id: "desc" }],
				take: 500,
			});
			if (!candidates.length) break;
			matches.push(
				...(await this.db.$queryRaw<{ id: string; sentAt: Date }[]>(
					organizationSearchSql(
						input,
						candidates.map((row) => row.id),
					),
				)),
			);
			if (candidates.length < 500) break;
			cursor = candidates.at(-1);
		}
		const page = matches.slice(0, input.limit);
		const rows = await this.db.emailMessage.findMany({
			where: {
				id: { in: page.map((row) => row.id) },
				AND: [organizationScopeWhere(userId, input, folderIds)],
			},
			select: {
				id: true,
				threadId: true,
				subject: true,
				fromEmail: true,
				fromName: true,
				sentAt: true,
				snippet: true,
				isRead: true,
				starred: true,
				personalStates: {
					where: { userId },
					select: { isRead: true, starred: true },
					take: 1,
				},
				personalLabels: {
					where: { userId },
					select: { label: { select: { id: true, name: true, color: true } } },
				},
			},
		});
		const byId = new Map(rows.map((row) => [row.id, row]));
		const last = page.at(-1);
		return {
			items: page.flatMap((row) => {
				const value = byId.get(row.id);
				return value ? [personalProjection(value)] : [];
			}),
			nextCursor:
				matches.length > input.limit && last
					? { sentAt: last.sentAt.toISOString(), id: last.id }
					: null,
		};
	}
	async applyForIncoming(
		userId: string,
		messageId: string,
		mailboxAccountId?: string | null,
	) {
		return this.apply(userId, messageId, "INCOMING", mailboxAccountId);
	}
	async applyForOutgoing(
		userId: string,
		messageId: string,
		mailboxAccountId?: string | null,
	) {
		return this.apply(userId, messageId, "OUTGOING", mailboxAccountId);
	}
	private async apply(
		userId: string,
		messageId: string,
		direction: "INCOMING" | "OUTGOING",
		mailboxAccountId?: string | null,
	) {
		await this.access.assert(userId, "mail", "read");
		return this.db.$transaction(async (tx) => {
			await this.lock(tx, userId);
			const message = await tx.emailMessage.findFirst({
				where: { id: messageId, AND: [readableMailMessages(userId)] },
				include: { attachments: { select: { filename: true } } },
			});
			if (!message) throw new NotFoundException("Message not found.");
			const accountScope = {
				OR: [
					{ mailboxAccountId: null },
					...(mailboxAccountId ? [{ mailboxAccountId }] : []),
				],
			};
			const [rules, blacklist] = await Promise.all([
				tx.mailRule.findMany({
					where: { userId, direction, enabled: true, ...accountScope },
					orderBy: [{ priority: "asc" }, { id: "asc" }],
					take: 200,
				}),
				tx.mailBlacklist.findMany({
					where: { userId, ...accountScope },
					take: 2000,
				}),
			]);
			const addresses =
				direction === "INCOMING"
					? [message.fromEmail]
					: recipientEmails(message.recipients);
			const blacklisted = blacklist.some((entry) =>
				addresses.some((address) => blacklistMatches(address, entry)),
			);
			const actions: MailAction[] = [];
			const matchedRuleIds: string[] = [];
			if (!blacklisted)
				for (const rule of rules) {
					const conditions = mailConditionsSchema.safeParse(rule.conditions);
					const parsed = mailActionsSchema.safeParse(rule.actions);
					if (
						!conditions.success ||
						!parsed.success ||
						!ruleMatches(message, conditions.data, rule.match)
					)
						continue;
					actions.push(...parsed.data);
					matchedRuleIds.push(rule.id);
					if (rule.stopProcessing) break;
				}
			if (blacklisted) actions.push({ type: "trash" }, { type: "mute" });
			const { patch, labelIds } = actionPatch(actions, new Date());
			if (patch.folderId) {
				const folder = await tx.mailFolder.findFirst({
					where: { id: patch.folderId, userId },
				});
				if (
					!folder ||
					(folder.mailboxAccountId &&
						folder.mailboxAccountId !== mailboxAccountId)
				)
					delete patch.folderId;
			}
			if (Object.keys(patch).length || labelIds.length) {
				await tx.mailPersonalState.createMany({
					data: [
						{
							userId,
							messageId,
							isRead: message.isRead,
							starred: message.starred,
							deletedAt: message.deletedAt,
						},
					],
					skipDuplicates: true,
				});
				if (Object.keys(patch).length)
					await tx.mailPersonalState.updateMany({
						where: { userId, messageId },
						data: patch,
					});
				const labels = await tx.mailLabel.findMany({
					where: { userId, id: { in: labelIds } },
					select: { id: true },
				});
				if (labels.length)
					await tx.mailLabelMessage.createMany({
						data: labels.map((label) => ({
							userId,
							messageId,
							labelId: label.id,
						})),
						skipDuplicates: true,
					});
			}
			return {
				blacklisted,
				notificationsMuted: patch.notificationsMuted === true,
				matchedRuleIds,
			};
		});
	}
}
