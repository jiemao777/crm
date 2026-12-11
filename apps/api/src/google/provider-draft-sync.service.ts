import { type Db, Prisma } from "@crm/db";
import { Injectable, Logger } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { assertMailDraftEditable } from "../mail-automation/mail-job-lock";
import { ZohoCredentialsService } from "../zoho/zoho-credentials.service";
import { contentVersion } from "./email-draft.service";
import { assertMailDraftSourceReadable } from "./mail-draft-access";
import { assertMailDraftAttachmentSources } from "./mail-draft-attachment-access";
import { externalReplyIdentity } from "./mail-reply-headers";
import {
	compileProviderDraft,
	newProviderDraftMessageId,
	PROVIDER_DRAFT_SELECT,
	providerDraftMimeFingerprint,
	providerDraftVersion,
	readProviderDraft,
} from "./provider-draft-content";
import {
	type ProviderDraftEntry,
	type ProviderDraftMailbox,
	withProviderDraftMailbox,
} from "./provider-draft-imap";

const accountScope = {
	provider: "ZOHO",
	enabled: true,
	imapHost: { not: null },
	encryptedPassword: { not: null },
} satisfies Prisma.MailboxAccountWhereInput;

const accountSelect = {
	id: true,
	userId: true,
	email: true,
	imapHost: true,
	imapPort: true,
	imapSecure: true,
	encryptedPassword: true,
	provider: true,
	legacyDefault: true,
} as const;

type Account = Prisma.MailboxAccountGetPayload<{
	select: typeof accountSelect;
}>;
type DbTx = Prisma.TransactionClient;
type DraftLink = Prisma.MailProviderDraftGetPayload<object>;
type SavedDraft = Prisma.EmailDraftGetPayload<{
	select: typeof PROVIDER_DRAFT_SELECT;
}>;

export type ProviderDraftPushInput = {
	draftId: string;
	expectedContentVersion: string;
	expectedAttachmentIds: string[];
};
type PublishStatus = "synced" | "conflict" | "local" | "failed";

function locationMatches(
	link: DraftLink,
	mailbox: ProviderDraftMailbox,
	entry: ProviderDraftEntry | undefined,
) {
	return (
		!!entry &&
		link.folderPath === mailbox.path &&
		link.uidValidity === mailbox.uidValidity &&
		link.remoteUid === BigInt(entry.uid)
	);
}

function location(mailbox: ProviderDraftMailbox, uid: number) {
	return {
		folderPath: mailbox.path,
		uidValidity: mailbox.uidValidity,
		remoteUid: BigInt(uid),
	};
}

async function lockedDraft(tx: DbTx, draftId: string, userId: string) {
	const locked = await tx.$queryRaw<{ id: string }[]>`
		SELECT id FROM "emailDraft" WHERE id = ${draftId} AND "userId" = ${userId}
		AND status = 'DRAFT' FOR UPDATE
	`;
	if (!locked.length) return null;
	return tx.emailDraft.findUnique({
		where: { id: draftId },
		select: PROVIDER_DRAFT_SELECT,
	});
}

function snapshotMatches(draft: SavedDraft, input: ProviderDraftPushInput) {
	const expected = new Set(input.expectedAttachmentIds);
	return (
		contentVersion(draft) === input.expectedContentVersion &&
		expected.size === draft.attachments.length &&
		draft.attachments.every(({ id }) => expected.has(id))
	);
}

@Injectable()
export class ProviderDraftSyncService {
	private readonly logger = new Logger(ProviderDraftSyncService.name);
	protected readonly openMailbox = withProviderDraftMailbox;

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly credentials: ZohoCredentialsService,
	) {}

	async push(
		input: ProviderDraftPushInput,
		userId: string,
	): Promise<{ status: PublishStatus }> {
		await requireWorkspaceRole(this.db, userId);
		const sender = await this.db.emailDraft.findFirst({
			where: { id: input.draftId, userId, status: "DRAFT" },
			select: { senderAccountId: true, senderOwnerId: true },
		});
		if (!sender || (sender.senderOwnerId && sender.senderOwnerId !== userId))
			return { status: "local" };
		const accounts = await this.db.mailboxAccount.findMany({
			where: {
				...accountScope,
				userId,
				...(sender.senderAccountId ? { id: sender.senderAccountId } : {}),
			},
			select: accountSelect,
			take: 2,
		});
		const [account] = accounts;
		if (!account || accounts.length !== 1 || !this.credentials.isConfigured())
			return { status: "local" };
		try {
			const link = await this.db.$transaction(async (tx) => {
				const draft = await lockedDraft(tx, input.draftId, userId);
				if (!draft || !snapshotMatches(draft, input)) return null;
				await assertMailDraftSourceReadable(tx, userId, draft);
				await assertMailDraftAttachmentSources(tx, userId, draft);
				const messageId = newProviderDraftMessageId(draft.id);
				return tx.mailProviderDraft.upsert({
					where: { draftId: draft.id },
					create: {
						draftId: draft.id,
						mailboxAccountId: account.id,
						messageId,
						remoteKey: `mid:${messageId}`,
					},
					update: {},
				});
			});
			if (!link || link.mailboxAccountId !== account.id)
				return { status: "conflict" };
			const status = await this.run(account, false, async (tx, mailbox) => {
				const draft = await lockedDraft(tx, input.draftId, userId);
				if (
					!draft ||
					!snapshotMatches(draft, input) ||
					(draft.senderOwnerId && draft.senderOwnerId !== userId) ||
					(draft.senderAccountId && draft.senderAccountId !== account.id)
				)
					return "conflict";
				await assertMailDraftEditable(tx, draft.id);
				await assertMailDraftSourceReadable(tx, userId, draft);
				await assertMailDraftAttachmentSources(tx, userId, draft);
				const latest = await tx.mailProviderDraft.findUniqueOrThrow({
					where: { id: link.id },
				});
				return this.publish(tx, mailbox, account.email, latest, draft);
			});
			return { status: status ?? "failed" };
		} catch {
			this.logger.warn("Zoho draft publish did not complete");
			return { status: "failed" };
		}
	}

	async pull(userId?: string, mailboxAccountId?: string) {
		const result = {
			supported: 0,
			imported: 0,
			updated: 0,
			conflicts: 0,
			failed: 0,
		};
		if (!this.credentials.isConfigured()) return result;
		const accounts = await this.db.mailboxAccount.findMany({
			where: { ...accountScope, userId, id: mailboxAccountId },
			select: accountSelect,
			orderBy: { id: "asc" },
		});
		for (const account of accounts) {
			result.supported++;
			try {
				await requireWorkspaceRole(this.db, account.userId);
				await new AccessService(this.db).assert(account.userId, "mail", "read");
				const round = await this.run(account, true, (tx, mailbox) =>
					this.importDrafts(tx, account, mailbox),
				);
				if (!round) {
					result.failed++;
					continue;
				}
				for (const key of [
					"imported",
					"updated",
					"conflicts",
					"failed",
				] as const)
					result[key] += round[key];
			} catch {
				result.failed++;
				this.logger.warn("Zoho draft refresh did not complete");
			}
		}
		return result;
	}

	private async run<T>(
		account: Account,
		readOnly: boolean,
		operation: (tx: DbTx, mailbox: ProviderDraftMailbox) => Promise<T>,
	) {
		return this.db.$transaction(
			async (tx) => {
				const [lease] = await tx.$queryRaw<{ locked: boolean }[]>`
				SELECT pg_try_advisory_xact_lock(hashtextextended(${account.id}, 1182)) AS locked
			`;
				if (!lease?.locked) return null;
				const current = await tx.mailboxAccount.findFirst({
					where: { ...accountScope, id: account.id, userId: account.userId },
					select: accountSelect,
				});
				if (!current?.imapHost || !current.encryptedPassword) return null;
				if (current.email !== account.email) return null;
				const password = this.credentials.decrypt(current.encryptedPassword);
				return this.openMailbox(
					{ ...current, imapHost: current.imapHost },
					password,
					readOnly,
					(mailbox) => operation(tx, mailbox),
				);
			},
			{ timeout: 35_000 },
		);
	}

	private async publish(
		tx: DbTx,
		mailbox: ProviderDraftMailbox,
		from: string,
		link: DraftLink,
		draft: SavedDraft,
	): Promise<PublishStatus> {
		const entries = await mailbox.entries();
		const prior = entries.get(link.remoteKey);
		const messageId = link.messageId ?? newProviderDraftMessageId(draft.id);
		const key = `mid:${messageId}`;
		const candidate = entries.get(key);
		const version = providerDraftVersion(draft);
		const unchanged = locationMatches(link, mailbox, prior);
		if (
			unchanged &&
			link.localVersion === version &&
			candidate?.uid === prior?.uid
		)
			return "synced";

		const raw = await compileProviderDraft(draft, from, messageId, version);
		let uid: number;
		if (candidate?.revision === version) {
			const saved = await mailbox.read(candidate);
			if (
				!saved ||
				(await providerDraftMimeFingerprint(saved)) !==
					(await providerDraftMimeFingerprint(raw))
			)
				return "conflict";
			uid = candidate.uid;
		} else {
			if ((link.remoteUid !== null && !unchanged) || (candidate && !unchanged))
				return "conflict";
			uid = await mailbox.append(raw, key, version);
		}
		if (
			link.remoteUid !== null &&
			link.folderPath === mailbox.path &&
			link.uidValidity === mailbox.uidValidity &&
			link.remoteUid !== BigInt(uid)
		) {
			await mailbox.hidePrevious(link.remoteUid);
		}
		await tx.mailProviderDraft.update({
			where: { id: link.id },
			data: {
				...location(mailbox, uid),
				messageId,
				remoteKey: key,
				localVersion: version,
			},
		});
		return "synced";
	}

	private async importDrafts(
		tx: DbTx,
		account: Account,
		mailbox: ProviderDraftMailbox,
	) {
		const entries = await mailbox.entries();
		const links = await tx.mailProviderDraft.findMany({
			where: { mailboxAccountId: account.id },
		});
		const byKey = new Map(links.map((link) => [link.remoteKey, link]));
		for (const link of links) {
			if (link.draftId && !link.messageId)
				byKey.set(`mid:${newProviderDraftMessageId(link.draftId)}`, link);
		}
		const result = { imported: 0, updated: 0, conflicts: 0, failed: 0 };
		for (const entry of entries.values()) {
			const link = byKey.get(entry.key);
			if (
				link &&
				(!link.draftId ||
					!link.localVersion ||
					link.remoteKey !== entry.key ||
					locationMatches(link, mailbox, entry))
			)
				continue;
			const draft = link?.draftId
				? await lockedDraft(tx, link.draftId, account.userId)
				: null;
			if (link && !draft) continue;
			if (
				draft &&
				((draft.senderAccountId && draft.senderAccountId !== account.id) ||
					providerDraftVersion(draft) !== link?.localVersion)
			) {
				result.conflicts++;
				continue;
			}
			if (
				draft &&
				(await tx.mailSendJob.count({
					where: { draftId: draft.id, status: { in: ["PENDING", "RUNNING"] } },
				}))
			) {
				result.conflicts++;
				continue;
			}
			const raw = await mailbox.read(entry);
			if (!raw) {
				result.failed++;
				continue;
			}
			let imported: Awaited<ReturnType<typeof readProviderDraft>>;
			try {
				imported = await readProviderDraft(raw);
			} catch {
				result.failed++;
				continue;
			}
			const { editorDocument, attachments, inReplyTo, ...fields } = imported;
			const reply =
				draft && (draft.inReplyTo || draft.composeMode === "FORWARD")
					? null
					: await externalReplyIdentity(tx, account, inReplyTo);
			const data = {
				...fields,
				...reply,
				editorDocument: editorDocument as Prisma.InputJsonValue,
			};
			const saved = draft
				? await tx.emailDraft.update({
						where: { id: draft.id },
						data: {
							...data,
							attachments: { deleteMany: {}, create: attachments },
						},
						select: PROVIDER_DRAFT_SELECT,
					})
				: await tx.emailDraft.create({
						data: {
							...data,
							userId: account.userId,
							senderAccountId: account.id,
							attachments: { create: attachments },
						},
						select: PROVIDER_DRAFT_SELECT,
					});
			const remote = {
				...location(mailbox, entry.uid),
				localVersion: providerDraftVersion(saved),
			};
			if (link) {
				await tx.mailProviderDraft.update({
					where: { id: link.id },
					data: remote,
				});
				result.updated++;
			} else {
				await tx.mailProviderDraft.create({
					data: {
						...remote,
						mailboxAccountId: account.id,
						draftId: saved.id,
						remoteKey: entry.key,
						messageId: entry.messageId,
					},
				});
				result.imported++;
			}
		}
		return result;
	}
}
