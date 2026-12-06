import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { type Db, GoogleSyncStatus } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	Logger,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { changeMailboxPermissions } from "../access/mailbox-permission-lifecycle";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	contentVersion,
	DRAFT_SELECT,
	presentDraft,
} from "../google/email-draft.service";
import { GmailClient } from "../google/gmail.client";
import { GmailSyncService } from "../google/gmail-sync.service";
import { GMAIL_SCOPE } from "../google/google.constants";
import { GoogleTokenService } from "../google/google-token.service";
import { ProviderDraftSyncService } from "../google/provider-draft-sync.service";
import { assertDistributedSender } from "../mail/distributed-sender";
import { mailSendingEnabled } from "../mail/mail-runtime";
import { safeSyncReason } from "../mail/sync-safety";
import { assertMailDraftEditable } from "../mail-automation/mail-job-lock";
import { ZohoCredentialsService } from "../zoho/zoho-credentials.service";
import { ZohoMailService } from "../zoho/zoho-mail.service";
import { ZohoSmtpService } from "../zoho/zoho-smtp.service";
import {
	accountCanSend,
	accountCapabilities,
	assertMailboxAccount,
	resolveMailboxAlias,
} from "./mail-account-access";
import {
	type ProviderMailboxSyncOutcome,
	presentMailboxSyncResult,
	runMailboxSync,
} from "./mail-account-sync-result";
import type {
	ConnectMailboxAccountInput,
	deleteMailboxAccountInput,
	saveMailboxAccountGrantInput,
	selectMailboxSenderInput,
	updateMailboxAccountInput,
} from "./mail-accounts.contracts";

const FOREGROUND_SYNC_INTERVAL_MS = 60_000;

const ZOHO_HOSTS: Record<string, string> = {
	"imap.zoho.com": "smtp.zoho.com",
	"imap.zoho.eu": "smtp.zoho.eu",
	"imap.zoho.in": "smtp.zoho.in",
	"imap.zoho.com.au": "smtp.zoho.com.au",
	"imap.zoho.jp": "smtp.zoho.jp",
	"imap.zoho.com.cn": "smtp.zoho.com.cn",
	"imap.zoho.sa": "smtp.zoho.sa",
};

@Injectable()
export class MailAccountsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly credentials: ZohoCredentialsService,
		private readonly imap: ZohoMailService,
		private readonly smtp: ZohoSmtpService,
		private readonly tokens: GoogleTokenService,
		private readonly gmail: GmailClient,
		private readonly gmailSync: GmailSyncService,
		private readonly providerDrafts?: ProviderDraftSyncService,
	) {}

	async list(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await this.ensureLegacy(userId);
		const legacyGrants = await this.db.accessMailboxGrant.findMany({
			where: {
				recipientId: userId,
				OR: [{ canRead: true }, { canSend: true }, { canDownload: true }],
			},
			select: { ownerId: true },
		});
		const rows = await this.db.mailboxAccount.findMany({
			where: {
				user: {
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
				},
				OR: [
					{ userId },
					{
						grants: {
							some: {
								recipientId: userId,
								OR: [
									{ canRead: true },
									{ canSend: true },
									{ canDownload: true },
								],
							},
						},
					},
					{
						legacyDefault: true,
						user: { mailboxSharesGiven: { some: { recipientId: userId } } },
					},
					{
						legacyDefault: true,
						userId: { in: legacyGrants.map((grant) => grant.ownerId) },
					},
				],
			},
			include: {
				legacyZohoMailbox: { select: { userId: true, autoCreate: true } },
				folders: {
					where: { initialInboxThroughUid: { not: null } },
					select: { id: true },
					take: 1,
				},
				syncs: {
					where: {
						OR: [{ source: "gmail" }, { source: { startsWith: "gmail:" } }],
					},
					select: { userId: true, source: true, autoCreate: true },
				},
				aliases: {
					select: {
						id: true,
						email: true,
						displayName: true,
						verifiedAt: true,
						version: true,
					},
				},
			},
			orderBy: [{ userId: "asc" }, { createdAt: "asc" }],
		});
		const items = await Promise.all(
			rows.map(async (row) => {
				const capabilities = await accountCapabilities(this.db, userId, row);
				const gmailSyncs =
					row.provider === "GMAIL"
						? row.syncs.filter(
								(sync) =>
									sync.userId === row.userId &&
									(sync.source === "gmail" ||
										sync.source === `gmail:${row.id}`),
							)
						: [];
				const autoCreate =
					row.legacyZohoMailbox?.userId === row.userId
						? row.legacyZohoMailbox.autoCreate
						: gmailSyncs.length
							? gmailSyncs.some((sync) => sync.autoCreate)
							: row.autoCreate;
				return {
					id: row.id,
					ownerId: row.userId,
					provider: row.provider,
					email: row.email,
					label: row.label,
					enabled: row.enabled,
					initialInboxSync:
						row.enabled && row.userId === userId && row.folders.length > 0,
					version: row.version,
					owned: row.userId === userId,
					legacyDefault: row.legacyDefault,
					imapHost: row.userId === userId ? row.imapHost : null,
					imapPort: row.userId === userId ? row.imapPort : null,
					imapSecure: row.userId === userId ? row.imapSecure : null,
					smtpHost: row.userId === userId ? row.smtpHost : null,
					smtpPort: row.userId === userId ? row.smtpPort : null,
					smtpSecure: row.userId === userId ? row.smtpSecure : null,
					status: row.status,
					lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
					lastError: row.lastError ? safeSyncReason(row.lastError) : null,
					retryAfter: row.retryAfter?.toISOString() ?? null,
					autoCreate,
					...capabilities,
					canSend:
						capabilities.canSend &&
						this.credentials.isConfigured() &&
						mailSendingEnabled(),
					aliases: row.aliases
						.filter(
							(alias) => row.userId === userId || alias.verifiedAt !== null,
						)
						.map((alias) => ({
							...alias,
							verified: alias.verifiedAt !== null,
							verifiedAt: alias.verifiedAt?.toISOString() ?? null,
						})),
				};
			}),
		);
		return {
			configured: this.credentials.isConfigured(),
			items: items.filter(
				(item) =>
					item.owned || item.canRead || item.canSend || item.canDownload,
			),
		};
	}

	async ensureLegacy(userId: string) {
		const legacy = await this.db.zohoMailbox.findUnique({
			where: { userId },
			include: { folders: true },
		});
		if (!legacy) return null;
		const existing = await this.db.mailboxAccount.findUnique({
			where: { legacyZohoMailboxId: legacy.id },
		});
		const account =
			existing ??
			(await this.db.mailboxAccount.create({
				data: {
					userId,
					provider: "ZOHO",
					email: legacy.email.toLowerCase(),
					label: "",
					enabled: true,
					legacyDefault: true,
					legacyZohoMailboxId: legacy.id,
					imapHost: legacy.host,
					imapPort: legacy.port,
					imapSecure: legacy.secure,
					smtpHost: ZOHO_HOSTS[legacy.host] ?? null,
					smtpPort: 465,
					smtpSecure: true,
					encryptedPassword: legacy.encryptedPassword,
					status: legacy.status,
					lastSyncedAt: legacy.lastSyncedAt,
					lastError: legacy.lastError,
					retryAfter: legacy.retryAfter,
					autoCreate: legacy.autoCreate,
					folders: {
						create: legacy.folders.map((folder) => ({
							kind: folder.kind,
							path: folder.path,
							uidValidity: folder.uidValidity,
							lastUid: folder.lastUid,
						})),
					},
				},
			}));
		if (account.legacyDefault && account.email === legacy.email.toLowerCase())
			await this.db.emailMessageSync.updateMany({
				where: {
					userId,
					mailboxAccountId: null,
					OR: [
						{
							source: "zoho",
							OR: [
								{
									mailboxAddress: {
										equals: account.email,
										mode: "insensitive",
									},
								},
								{ mailboxAddress: null },
							],
						},
						{
							source: "crm-smtp",
							message: {
								fromEmail: { equals: account.email, mode: "insensitive" },
							},
							OR: [
								{
									mailboxAddress: {
										equals: account.email,
										mode: "insensitive",
									},
								},
								{ mailboxAddress: null },
							],
						},
					],
				},
				data: { mailboxAccountId: account.id },
			});
		return account;
	}

	async connect(userId: string, input: ConnectMailboxAccountInput) {
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "mail", "update");
		if (!this.credentials.isConfigured())
			throw new ServiceUnavailableException(
				"Mailbox credentials encryption is not configured.",
			);
		if (
			input.provider === "ZOHO" &&
			(ZOHO_HOSTS[input.imapHost] !== input.smtpHost ||
				input.imapPort !== 993 ||
				!input.imapSecure ||
				input.smtpPort !== 465 ||
				!input.smtpSecure)
		)
			throw new BadRequestException(
				"Choose matching secure Zoho IMAP and SMTP region settings.",
			);
		if (
			(!input.imapSecure && input.imapPort === 993) ||
			(!input.smtpSecure && input.smtpPort === 465)
		)
			throw new BadRequestException("Implicit TLS ports require secure mode.");
		const current = input.accountId
			? await this.owned(userId, input.accountId)
			: null;
		if (
			current &&
			(current.provider === "GMAIL" ||
				current.email !== input.email ||
				current.provider !== input.provider)
		)
			throw new BadRequestException(
				"Create another mailbox account when changing the mailbox identity.",
			);
		if (current && current.version !== input.version)
			throw new ConflictException("The mailbox account settings changed.");
		const verified = await this.imap.verify({
			email: input.email,
			host: input.imapHost,
			port: input.imapPort,
			secure: input.imapSecure,
			password: input.password,
		});
		await this.smtp.verifyConnection({
			email: input.email,
			host: input.smtpHost,
			port: input.smtpPort,
			secure: input.smtpSecure,
			password: input.password,
		});
		const data = {
			label: input.label,
			imapHost: input.imapHost,
			imapPort: input.imapPort,
			imapSecure: input.imapSecure,
			smtpHost: input.smtpHost,
			smtpPort: input.smtpPort,
			smtpSecure: input.smtpSecure,
			encryptedPassword: this.credentials.encrypt(input.password),
			enabled: true,
			status: GoogleSyncStatus.IDLE,
			lastError: null,
			retryAfter: null,
		};
		const accountId = await this.db.$transaction(async (tx) => {
			const account = current
				? await tx.mailboxAccount.update({
						where: { id: current.id, userId, version: input.version },
						data: { ...data, version: { increment: 1 } },
					})
				: await tx.mailboxAccount.create({
						data: {
							...data,
							userId,
							provider: input.provider,
							email: input.email,
						},
					});
			for (const folder of verified.folders) {
				const prior = await tx.mailboxAccountFolder.findUnique({
					where: {
						mailboxAccountId_path: {
							mailboxAccountId: account.id,
							path: folder.path,
						},
					},
				});
				if (prior)
					await tx.mailboxAccountFolder.update({
						where: { id: prior.id },
						data: { kind: folder.kind },
					});
				else
					await tx.mailboxAccountFolder.create({
						data: {
							mailboxAccountId: account.id,
							path: folder.path,
							kind: folder.kind,
							uidValidity: folder.snapshot.uidValidity,
							lastUid: folder.snapshot.lastUid,
							initialInboxThroughUid:
								!current && folder.snapshot.lastUid > 0
									? folder.snapshot.lastUid
									: null,
						},
					});
			}
			await tx.mailboxAccountFolder.deleteMany({
				where: {
					mailboxAccountId: account.id,
					path: { notIn: verified.folders.map((folder) => folder.path) },
				},
			});
			return account.id;
		});
		const result = await this.list(userId);
		if (
			!current &&
			verified.folders.some((folder) => folder.snapshot.lastUid > 0)
		)
			this.imap.startInitialInboxSync(accountId, userId);
		const drafts = this.providerDrafts;
		if (!current && input.provider === "ZOHO" && drafts)
			void withAccess(null, () => drafts.pull(userId, accountId)).catch(() =>
				Logger.warn(
					"Initial Zoho draft sync could not start",
					MailAccountsService.name,
				),
			);
		return result;
	}

	async recordLegacyConnection(userId: string) {
		const legacy = await this.db.zohoMailbox.findUniqueOrThrow({
			where: { userId },
			include: { folders: true },
		});
		const previous = await this.db.mailboxAccount.findUnique({
			where: { legacyZohoMailboxId: legacy.id },
		});
		if (previous && previous.email !== legacy.email.toLowerCase())
			await this.db.mailboxAccount.update({
				where: { id: previous.id },
				data: {
					legacyZohoMailboxId: null,
					enabled: false,
					encryptedPassword: null,
					version: { increment: 1 },
				},
			});
		const data = {
			enabled: true,
			legacyZohoMailboxId: legacy.id,
			imapHost: legacy.host,
			imapPort: legacy.port,
			imapSecure: legacy.secure,
			smtpHost: ZOHO_HOSTS[legacy.host] ?? null,
			smtpPort: 465,
			smtpSecure: true,
			encryptedPassword: legacy.encryptedPassword,
			status: legacy.status,
			lastError: legacy.lastError,
			retryAfter: legacy.retryAfter,
			autoCreate: legacy.autoCreate,
		};
		const existing = await this.db.mailboxAccount.findUnique({
			where: {
				userId_provider_email: {
					userId,
					provider: "ZOHO",
					email: legacy.email.toLowerCase(),
				},
			},
		});
		return existing
			? this.db.mailboxAccount.update({
					where: { id: existing.id },
					data: { ...data, version: { increment: 1 } },
				})
			: this.db.mailboxAccount.create({
					data: {
						...data,
						userId,
						provider: "ZOHO",
						email: legacy.email.toLowerCase(),
						legacyDefault: false,
					},
				});
	}

	async update(
		userId: string,
		input: z.infer<typeof updateMailboxAccountInput>,
	) {
		const account = await this.owned(userId, input.accountId);
		await new AccessService(this.db).assert(userId, "mail", "update");
		if (
			input.enabled &&
			account.provider === "GMAIL" &&
			account.status === "NEEDS_RECONNECT"
		)
			throw new BadRequestException(
				"Authorize this Gmail mailbox again before enabling it.",
			);
		await this.db.$transaction(async (tx) => {
			const changed = await tx.mailboxAccount.updateMany({
				where: { id: input.accountId, userId, version: input.version },
				data: {
					label: input.label,
					enabled: input.enabled,
					autoCreate: input.autoCreate,
					version: { increment: 1 },
				},
			});
			if (!changed.count)
				throw new ConflictException("The mailbox account settings changed.");
			if (input.autoCreate === undefined) return;
			await tx.mailboxSync.updateMany({
				where: { userId, mailboxAccountId: input.accountId },
				data: { autoCreate: input.autoCreate },
			});
			if (account.legacyZohoMailboxId)
				await tx.zohoMailbox.updateMany({
					where: { id: account.legacyZohoMailboxId, userId },
					data: { autoCreate: input.autoCreate },
				});
		});
		return this.list(userId);
	}

	async disconnect(userId: string, accountId: string) {
		const account = await this.owned(userId, accountId);
		await new AccessService(this.db).assert(userId, "mail", "update");
		await this.db.$transaction(async (tx) => {
			if (account.provider === "GMAIL" && account.oauthAccountId)
				await tx.account.updateMany({
					where: {
						id: account.oauthAccountId,
						userId,
						providerId: "google-mail",
					},
					data: {
						accessToken: null,
						refreshToken: null,
						scope: null,
						accessTokenExpiresAt: null,
					},
				});
			await tx.mailboxAccount.update({
				where: { id: accountId, userId },
				data: {
					enabled: false,
					encryptedPassword: null,
					status: "NEEDS_RECONNECT",
					version: { increment: 1 },
				},
			});
		});
		return this.list(userId);
	}

	async deleteAccount(
		userId: string,
		input: z.infer<typeof deleteMailboxAccountInput>,
	) {
		await this.owned(userId, input.accountId);
		await new AccessService(this.db).assert(userId, "mail", "delete");
		const id = input.accountId;
		await this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "mailboxAccount" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`;
			const account = await tx.mailboxAccount.findFirst({
				where: { id, userId },
			});
			if (!account) throw new NotFoundException("邮箱不存在或已删除。");
			if (account.version !== input.version)
				throw new ConflictException("邮箱状态已改变，请刷新后重试。");
			if (
				account.enabled ||
				account.encryptedPassword ||
				account.status !== "NEEDS_RECONNECT"
			)
				throw new BadRequestException("请先断开邮箱，再删除绑定。");
			if (
				account.legacyDefault ||
				account.legacyZohoMailboxId ||
				account.oauthAccountId
			)
				throw new BadRequestException(
					"此邮箱关联旧版账号或 OAuth 授权，目前仅支持断开，不能删除。",
				);
			const [usage] = await tx.$queryRaw<Array<{ used: boolean }>>`
				SELECT EXISTS (
					SELECT 1 FROM "emailMessageSync" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailboxSync" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "emailDraft" WHERE "senderAccountId" = ${id}
					UNION ALL SELECT 1 FROM "emailSendAttempt" WHERE "senderAccountId" = ${id} OR "mailboxId" = ${id}
					UNION ALL SELECT 1 FROM "mailDistribution" WHERE "mailboxId" = ${id}
					UNION ALL SELECT 1 FROM "mailQuickText" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailFolder" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailRule" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailBlacklist" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailImportJob" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailboxAlias" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailboxAccountGrant" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailReadReceipt" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailAutoReplyPreference" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailAutoReplyRecipientState" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailAutoReplyEvent" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailAutoReplyDelivery" WHERE "mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "mailPreference" WHERE settings->>'defaultSenderMailboxAccountId' = ${id}
					UNION ALL SELECT 1 FROM "emailMessageSync" s JOIN "mailboxAccountFolder" f ON f.id = s."folderId" WHERE f."mailboxAccountId" = ${id}
					UNION ALL SELECT 1 FROM "emailMessageSyncLabel" l JOIN "mailboxAccountFolder" f ON f.id = l."folderId" WHERE f."mailboxAccountId" = ${id}
				) AS used`;
			if (usage?.used)
				throw new BadRequestException(
					"邮箱仍有邮件、草稿、授权或其他关联记录，不能删除。请保留断开状态；默认发件邮箱、授权等设置需先解除。",
				);
			await tx.mailboxAccount.delete({
				where: { id, userId, version: input.version },
			});
		});
		return { deleted: true };
	}

	async selectSender(
		userId: string,
		input: z.infer<typeof selectMailboxSenderInput>,
	) {
		await assertMailboxAccount(this.db, userId, input.accountId, "send");
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "emailDraft" WHERE id = ${input.draftId} AND "userId" = ${userId} FOR UPDATE`;
			await assertMailDraftEditable(tx, input.draftId);
			const draft = await tx.emailDraft.findFirst({
				where: { id: input.draftId, userId },
				select: DRAFT_SELECT,
			});
			if (!draft) throw new NotFoundException("Draft not found.");
			if (!["DRAFT", "FAILED"].includes(draft.status) || draft.currentAttemptId)
				throw new ConflictException("This submission cannot change sender.");
			if (contentVersion(draft) !== input.contentVersion)
				throw new ConflictException(
					"The draft changed. Reload before changing sender.",
				);
			const account = await assertMailboxAccount(
				tx,
				userId,
				input.accountId,
				"send",
			);
			await assertDistributedSender(
				tx,
				userId,
				draft.originMessageId,
				account.userId,
			);
			await resolveMailboxAlias(tx, account, input.aliasId);
			const changed = await tx.emailDraft.update({
				where: { id: draft.id },
				data: {
					senderOwnerId: account.userId === userId ? null : account.userId,
					senderAccountId: account.id,
					senderAliasId: input.aliasId,
				},
				select: DRAFT_SELECT,
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "mail.sender",
					targetId: draft.id,
					before: {
						senderAccountId: draft.senderAccountId,
						senderAliasId: draft.senderAliasId,
						senderOwnerId: draft.senderOwnerId,
					},
					after: {
						senderAccountId: account.id,
						senderAliasId: input.aliasId,
						senderOwnerId: changed.senderOwnerId,
					},
				},
			});
			return presentDraft(changed);
		});
	}

	async grants(userId: string, accountId: string) {
		await this.owned(userId, accountId);
		return this.db.mailboxAccountGrant.findMany({
			where: { mailboxAccountId: accountId },
			select: {
				recipientId: true,
				canRead: true,
				canSend: true,
				canDownload: true,
				version: true,
			},
			orderBy: { recipientId: "asc" },
		});
	}

	async recipients(userId: string, accountId: string) {
		await this.owned(userId, accountId);
		await new AccessService(this.db).assert(userId, "mail", "share");
		return this.db.user.findMany({
			where: {
				id: { not: userId },
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
			select: { id: true, name: true, email: true },
			orderBy: [{ name: "asc" }, { id: "asc" }],
		});
	}

	async saveGrant(
		userId: string,
		input: z.infer<typeof saveMailboxAccountGrantInput>,
	) {
		const account = await this.owned(userId, input.accountId);
		await new AccessService(this.db).assert(userId, "mail", "share");
		await requireWorkspaceRole(this.db, input.recipientId);
		if (input.recipientId === userId || (input.canDownload && !input.canRead))
			throw new BadRequestException("Invalid mailbox account grant.");
		if (input.canSend && !accountCanSend(account))
			throw new BadRequestException("This account does not support sending.");
		return changeMailboxPermissions(
			this.db,
			{
				actorId: userId,
				ownerId: account.userId,
				recipientId: input.recipientId,
				action: "mailbox.grant",
				accountId: account.id,
			},
			async (tx) => {
				const where = {
					mailboxAccountId: account.id,
					recipientId: input.recipientId,
				};
				const before = await tx.mailboxAccountGrant.findUnique({
					where: { mailboxAccountId_recipientId: where },
				});
				if ((before?.version ?? 0) !== input.version)
					throw new ConflictException("The mailbox account grant changed.");
				const flags = {
					canRead: input.canRead,
					canSend: input.canSend,
					canDownload: input.canDownload,
				};
				const result = before
					? await tx.mailboxAccountGrant.update({
							where: { id: before.id },
							data: { ...flags, version: { increment: 1 } },
						})
					: await tx.mailboxAccountGrant.create({
							data: { ...where, ...flags, version: 1 },
						});
				return { before, after: flags, result };
			},
		);
	}

	async addAlias(
		userId: string,
		input: { accountId: string; email: string; displayName: string },
	) {
		const account = await this.owned(userId, input.accountId);
		await new AccessService(this.db).assert(userId, "mail", "update");
		if (!accountCanSend(account) || input.email === account.email)
			throw new BadRequestException(
				"Aliases require an active sending account and a different address.",
			);
		const existing = await this.db.mailboxAlias.findUnique({
			where: {
				mailboxAccountId_email: {
					mailboxAccountId: account.id,
					email: input.email,
				},
			},
		});
		const selection = {
			id: true,
			email: true,
			displayName: true,
			verifiedAt: true,
			version: true,
		} as const;
		const alias = existing
			? await this.db.mailboxAlias.update({
					where: { id: existing.id },
					data: { displayName: input.displayName, version: { increment: 1 } },
					select: selection,
				})
			: await this.db.mailboxAlias.create({
					data: {
						mailboxAccountId: account.id,
						email: input.email,
						displayName: input.displayName,
					},
					select: selection,
				});
		return { ...alias, verifiedAt: alias.verifiedAt?.toISOString() ?? null };
	}

	async requestAliasVerification(
		userId: string,
		input: { accountId: string; aliasId: string },
	) {
		await this.owned(userId, input.accountId);
		const alias = await this.db.mailboxAlias.findFirst({
			where: { id: input.aliasId, mailboxAccountId: input.accountId },
		});
		if (!alias) throw new NotFoundException("Mailbox alias not found.");
		if (
			alias.verificationExpiresAt &&
			alias.updatedAt.getTime() > Date.now() - 60_000
		)
			throw new ConflictException(
				"Wait one minute before requesting another verification code.",
			);
		const code = String(randomInt(100000, 1000000));
		await this.db.mailboxAlias.update({
			where: { id: alias.id },
			data: {
				verificationHash: this.aliasHash(alias.id, code),
				verificationExpiresAt: new Date(Date.now() + 10 * 60_000),
				version: { increment: 1 },
			},
		});
		await this.smtp.send(userId, {
			actorId: userId,
			accountId: input.accountId,
			to: [alias.email],
			subject: "Verify your CRM sending alias",
			body: `Your verification code is ${code}. It expires in 10 minutes.`,
		});
		return { sent: true };
	}

	async verifyAlias(
		userId: string,
		input: { accountId: string; aliasId: string; code: string },
	) {
		await this.owned(userId, input.accountId);
		await new AccessService(this.db).assert(userId, "mail", "update");
		const alias = await this.db.mailboxAlias.findFirst({
			where: { id: input.aliasId, mailboxAccountId: input.accountId },
		});
		if (
			!alias?.verificationHash ||
			!alias.verificationExpiresAt ||
			alias.verificationExpiresAt.getTime() <= Date.now()
		)
			throw new BadRequestException("Verification code is missing or expired.");
		const expected = Buffer.from(alias.verificationHash, "hex"),
			actual = Buffer.from(this.aliasHash(alias.id, input.code), "hex");
		if (
			expected.length !== actual.length ||
			!timingSafeEqual(expected, actual)
		) {
			await this.db.mailboxAlias.updateMany({
				where: { id: alias.id, version: alias.version },
				data: {
					verificationHash: null,
					verificationExpiresAt: null,
					version: { increment: 1 },
				},
			});
			throw new BadRequestException(
				"Incorrect verification code. Request another code.",
			);
		}
		const changed = await this.db.mailboxAlias.updateMany({
			where: { id: alias.id, version: alias.version },
			data: {
				verifiedAt: new Date(),
				verificationHash: null,
				verificationExpiresAt: null,
				version: { increment: 1 },
			},
		});
		if (!changed.count)
			throw new ConflictException("The alias verification request changed.");
		return this.list(userId);
	}

	async removeAlias(
		userId: string,
		input: { accountId: string; aliasId: string },
	) {
		await this.owned(userId, input.accountId);
		await new AccessService(this.db).assert(userId, "mail", "update");
		await this.db.mailboxAlias.deleteMany({
			where: { id: input.aliasId, mailboxAccountId: input.accountId },
		});
		return this.list(userId);
	}

	async reconcileGoogle(userId: string) {
		const accounts = await this.db.account.findMany({
			where: { userId, providerId: "google", scope: { contains: GMAIL_SCOPE } },
			orderBy: { createdAt: "asc" },
		});
		for (const oauth of accounts) {
			if (
				await this.db.mailboxAccount.findUnique({
					where: { oauthAccountId: oauth.id },
				})
			)
				continue;
			const token = await this.tokens.accessTokenFor(userId, "gmail", oauth.id);
			if (token.outcome !== "ok") continue;
			const profile = await this.gmail.profile(token.accessToken);
			if (profile.outcome !== "ok" || !profile.data.emailAddress) continue;
			if (
				await this.db.mailboxAccount.findUnique({
					where: {
						userId_provider_email: {
							userId,
							provider: "GMAIL",
							email: profile.data.emailAddress.toLowerCase(),
						},
					},
				})
			)
				continue;
			const existing = await this.db.mailboxSync.findUnique({
				where: { userId_source: { userId, source: "gmail" } },
			});
			const first = !(await this.db.mailboxAccount.count({
				where: { userId, provider: "GMAIL" },
			}));
			const account = await this.db.mailboxAccount.create({
				data: {
					userId,
					provider: "GMAIL",
					email: profile.data.emailAddress.toLowerCase(),
					oauthAccountId: oauth.id,
					legacyDefault: false,
					status: GoogleSyncStatus.IDLE,
				},
			});
			if (first && existing)
				await this.db.mailboxSync.update({
					where: { id: existing.id },
					data: { mailboxAccountId: account.id },
				});
			else
				await this.db.mailboxSync.create({
					data: {
						userId,
						source: `gmail:${account.id}`,
						mailboxAccountId: account.id,
						autoCreate: false,
					},
				});
		}
	}

	async syncForeground(userId: string) {
		const accounts = await this.db.mailboxAccount.findMany({
			where: { userId, enabled: true },
			select: { id: true, lastSyncedAt: true, status: true, lastError: true },
			orderBy: { createdAt: "asc" },
		});
		const now = Date.now();
		const due = accounts.filter(
			(account) =>
				!account.lastSyncedAt ||
				now - account.lastSyncedAt.getTime() >= FOREGROUND_SYNC_INTERVAL_MS,
		);
		const synced: string[] = [];
		const failed: { accountId: string; error: string }[] = [];
		for (const account of due) {
			if (account.status === GoogleSyncStatus.NEEDS_RECONNECT) {
				failed.push({
					accountId: account.id,
					error: safeSyncReason(account.lastError || "Reconnect required"),
				});
				continue;
			}
			try {
				const { sync } = await this.syncNow(userId, account.id);
				if (sync.status === "synced") synced.push(account.id);
				else
					failed.push({
						accountId: account.id,
						error: sync.reason ?? sync.status,
					});
			} catch (error) {
				failed.push({
					accountId: account.id,
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		return { accounts: accounts.length, synced, failed };
	}

	async syncNow(userId: string, accountId: string, backfill = false) {
		const account = await this.owned(userId, accountId);
		if (!account.enabled)
			throw new BadRequestException(
				"Reconnect or enable this mailbox account first.",
			);
		let outcome: ProviderMailboxSyncOutcome;
		if (account.provider === "GMAIL") {
			if (backfill)
				throw new BadRequestException(
					"Gmail only watches new history; historical backfill is unavailable.",
				);
			const row = await this.db.mailboxSync.findFirst({
				where: { userId, mailboxAccountId: accountId },
			});
			if (!row)
				throw new NotFoundException(
					"The Gmail account sync is not initialized.",
				);
			outcome = await runMailboxSync(() => this.gmailSync.sync(row));
		} else {
			if (account.legacyZohoMailboxId) {
				if (backfill)
					await this.db.zohoMailboxFolder.updateMany({
						where: { mailboxId: account.legacyZohoMailboxId },
						data: { lastUid: 0 },
					});
				const row = await this.db.zohoMailbox.findUniqueOrThrow({
					where: { id: account.legacyZohoMailboxId },
					include: { folders: true },
				});
				outcome = await runMailboxSync(() => this.imap.sync(row));
			} else {
				if (backfill)
					await this.db.mailboxAccountFolder.updateMany({
						where: { mailboxAccountId: accountId },
						data: { lastUid: 0 },
					});
				const row = await this.db.mailboxAccount.findUniqueOrThrow({
					where: { id: accountId },
					include: { folders: true },
				});
				outcome = await runMailboxSync(() => this.imap.syncAccount(row));
			}
		}
		const result = await this.list(userId);
		return {
			...result,
			sync: presentMailboxSyncResult(
				accountId,
				outcome,
				account.provider === "GMAIL" &&
					result.items.some(
						(item) =>
							item.id === accountId && item.status === GoogleSyncStatus.RUNNING,
					),
			),
		};
	}

	async runDue(now: Date, deadline: number) {
		const rows = await this.db.mailboxAccount.findMany({
			where: {
				enabled: true,
				provider: { not: "GMAIL" },
				legacyZohoMailboxId: null,
				user: { disabledAt: null },
				status: { not: GoogleSyncStatus.NEEDS_RECONNECT },
				OR: [{ retryAfter: null }, { retryAfter: { lte: now } }],
			},
			include: { folders: true },
			orderBy: { lastSyncedAt: { sort: "asc", nulls: "first" } },
		});
		const result = { attempted: 0, synced: 0, failed: 0, skipped: 0 };
		for (const row of rows) {
			if (Date.now() >= deadline) break;
			result.attempted++;
			const outcome = await this.imap.syncAccount(row);
			if (outcome.status === "synced") result.synced++;
			else if (outcome.status === "skipped") result.skipped++;
			else result.failed++;
		}
		return result;
	}

	private async owned(userId: string, accountId: string) {
		await requireWorkspaceRole(this.db, userId);
		const account = await this.db.mailboxAccount.findFirst({
			where: { id: accountId, userId },
		});
		if (!account) throw new NotFoundException("Mailbox account not found.");
		return account;
	}

	private aliasHash(aliasId: string, code: string) {
		return createHash("sha256").update(`${aliasId}:${code}`).digest("hex");
	}
}
