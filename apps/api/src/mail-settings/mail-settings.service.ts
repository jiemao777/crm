import { type Db, Prisma } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import {
	defaultMailPreferences,
	desktopNewMailEnabled,
	MAIL_COMPOSE_PREFERENCE_KEYS,
	type MailComposeScenario,
	type MailPreferenceOverride,
	type MailPreferenceStore,
	resolveMailPreferences,
} from "@crm/db/mail-preferences";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	MAIL_DRAFT_SOURCE_SELECT,
	mailDraftSourceReadCache,
	readMailDraftSource,
} from "../google/mail-draft-access";
import { unreadInboxMessages } from "../mail/mail-unread";
import { accountCanSend } from "../mail-accounts/mail-account-access";
import { MailLibraryService } from "../mail-library/mail-library.service";
import {
	preferenceStore,
	type SavePreferencesInput,
	type SaveQuickTextInput,
	savePreferencesInput,
} from "./mail-settings.contracts";

type Client = Prisma.TransactionClient;
type DesktopNotificationItem = {
	id: string;
	threadId?: string;
	fromEmail?: string;
	fromName?: string | null;
	subject?: string | null;
};
const accountSelection = {
	id: true,
	email: true,
	label: true,
	provider: true,
	enabled: true,
	smtpHost: true,
	encryptedPassword: true,
} as const;

@Injectable()
export class MailSettingsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly library: MailLibraryService,
	) {}

	async preferences(
		input: { mailboxAccountId?: string },
		userId: string,
		client: Client = this.db,
	) {
		await this.authorizeScope(client, userId, input.mailboxAccountId);
		const row = await client.mailPreference.findUnique({ where: { userId } });
		const store = this.readStore(row);
		const defaults = await this.readableValues(client, userId, store.defaults);
		const override = input.mailboxAccountId
			? (store.accounts[input.mailboxAccountId] ?? {})
			: {};
		const effective = await this.readableValues(
			client,
			userId,
			resolveMailPreferences(defaults, override, !!input.mailboxAccountId),
		);
		return {
			mailboxAccountId: input.mailboxAccountId ?? null,
			version: row?.version ?? null,
			defaults,
			override,
			effective,
			hasOverride: Object.keys(override).length > 0,
		};
	}

	async options(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const [accounts, templates] = await Promise.all([
			this.db.mailboxAccount.findMany({
				where: { userId },
				select: accountSelection,
				orderBy: [{ createdAt: "asc" }, { id: "asc" }],
			}),
			this.db.mailTemplate.findMany({
				where: { OR: [{ userId, scope: "PERSONAL" }, { scope: "TEAM" }] },
				select: {
					id: true,
					name: true,
					scope: true,
					subject: true,
					version: true,
				},
				orderBy: [{ name: "asc" }, { id: "asc" }],
			}),
		]);
		return {
			accounts: accounts.map(({ smtpHost, encryptedPassword, ...account }) => ({
				...account,
				canSend: accountCanSend({ ...account, smtpHost, encryptedPassword }),
			})),
			templates,
		};
	}

	async notifications(
		input: { startedAt?: string; after?: string; afterId?: string },
		userId: string,
		desktop = false,
	) {
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "mail", "read");
		const checkedAt = new Date();
		const preference = await this.db.mailPreference.findUnique({
			where: { userId },
			select: { settings: true, version: true, updatedAt: true },
		});
		const store = this.readStore(preference);
		const startedAt = input.startedAt ? new Date(input.startedAt) : checkedAt;
		const after = input.after ? new Date(input.after) : checkedAt;
		if (
			!Number.isFinite(startedAt.getTime()) ||
			!Number.isFinite(after.getTime()) ||
			startedAt > checkedAt ||
			after > checkedAt ||
			after < startedAt
		)
			throw new BadRequestException("Invalid new mail notification window.");
		const result = {
			startedAt: startedAt.toISOString(),
			checkedAt: checkedAt.toISOString(),
			preferenceVersion: preference?.version ?? null,
		};
		const checkpoint = {
			nextAfter: new Date(
				input.startedAt
					? Math.max(startedAt.getTime(), checkedAt.getTime() - 5000)
					: checkedAt.getTime(),
			).toISOString(),
			nextAfterId: null as string | null,
			hasMore: false,
		};
		if (!input.startedAt) return { ...result, ...checkpoint, items: [] };
		const accounts = await this.db.mailboxAccount.findMany({
			where: { userId },
			select: { id: true, provider: true, enabled: true, legacyDefault: true },
		});
		const enabled = accounts.filter(
			(account) =>
				account.enabled &&
				(desktop
					? store.defaults.desktopNewMailNotifications
					: resolveMailPreferences(store.defaults, store.accounts[account.id])
							.newMailNotifications),
		);
		const legacyEnabled = (provider: "GMAIL" | "ZOHO") => {
			const legacy = accounts.filter(
				(account) => account.legacyDefault && account.provider === provider,
			);
			return legacy.length
				? legacy.some((account) =>
						enabled.some((item) => item.id === account.id),
					)
				: desktop
					? store.defaults.desktopNewMailNotifications
					: store.defaults.newMailNotifications;
		};
		const providerSource = {
			OR: [
				{ source: { startsWith: "gmail" } },
				{ source: { startsWith: "zoho" } },
			],
		};
		const copies: Prisma.EmailMessageSyncWhereInput[] = [
			{
				mailboxAccountId: { in: enabled.map((account) => account.id) },
				...providerSource,
			},
			...(legacyEnabled("GMAIL")
				? [{ mailboxAccountId: null, source: "gmail" }]
				: []),
			...(legacyEnabled("ZOHO")
				? [
						{
							mailboxAccountId: null,
							source: "zoho",
						},
					]
				: []),
		];
		const rows = await this.db.emailMessageSync.findMany({
			where: {
				userId,
				inbox: true,
				createdAt: { lte: checkedAt },
				AND: [
					{ OR: copies },
					{
						OR: [
							{ direction: "INBOUND" },
							{ direction: null, message: { direction: "INBOUND" } },
						],
					},
					{
						OR: [
							{ createdAt: { gt: after } },
							...(input.afterId
								? [{ createdAt: after, id: { gt: input.afterId } }]
								: []),
						],
					},
				],
				message: {
					deletedAt: null,
					sentAt: { gte: startedAt, lte: checkedAt },
					AND: [
						{
							OR: [
								{ isRead: false, personalStates: { none: { userId } } },
								{ personalStates: { some: { userId, isRead: false } } },
							],
						},
						{
							personalStates: {
								none: {
									userId,
									OR: [
										{ notificationsMuted: true },
										{ archivedAt: { not: null } },
										{ deletedAt: { not: null } },
										{ folderId: { not: null } },
									],
								},
							},
						},
					],
				},
			},
			select: {
				id: true,
				createdAt: true,
				message: {
					select: {
						id: true,
						threadId: true,
						fromEmail: true,
						fromName: true,
						subject: true,
					},
				},
			},
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
			take: 51,
		});
		const page = rows.slice(0, 50);
		const last = page.at(-1);
		return {
			...result,
			...checkpoint,
			...(rows.length > 50 && last
				? {
						hasMore: true,
						nextAfter: last.createdAt.toISOString(),
						nextAfterId: last.id,
					}
				: {}),
			items: page.map((copy) => copy.message),
		};
	}

	async desktopNotifications(
		input: Parameters<MailSettingsService["readDesktopNotifications"]>[0],
		userId: string,
	) {
		const context = await new AccessService(this.db).requestContext(
			userId,
			"mailSettings.desktopNotifications",
			false,
		);
		return withAccess(context ?? { userId, grants: [], scopes: {} }, () =>
			this.readDesktopNotifications(input, userId),
		);
	}

	private async readDesktopNotifications(
		input: Partial<
			Record<
				"newMail" | "pendingMail" | "sendFailure",
				{ startedAt?: string; after?: string; afterId?: string }
			>
		>,
		userId: string,
	) {
		await requireWorkspaceRole(this.db, userId);
		const access = new AccessService(this.db);
		await access.assert(userId, "mail", "read");
		const preferences = await this.preferences({}, userId);
		const now = new Date();
		const feeds: Record<
			"newMail" | "pendingMail" | "sendFailure",
			null | {
				startedAt: string;
				nextAfter: string;
				nextAfterId: string | null;
				hasMore: boolean;
				items: DesktopNotificationItem[];
			}
		> = { newMail: null, pendingMail: null, sendFailure: null };
		let unread = 0;
		if (preferences.defaults.desktopNewMailNotifications) {
			feeds.newMail = await this.notifications(
				input.newMail ?? {},
				userId,
				true,
			);
			unread = await unreadInboxMessages(this.db, userId);
		}
		const canReadSource = mailDraftSourceReadCache(this.db, userId, true);
		for (const kind of ["pendingMail", "sendFailure"] as const) {
			const enabled =
				kind === "pendingMail"
					? preferences.defaults.desktopPendingMailNotifications
					: preferences.defaults.desktopSendFailureNotifications;
			if (!enabled) continue;
			const window = input[kind] ?? {};
			const startedAt = window.startedAt ? new Date(window.startedAt) : now;
			const after = window.after ? new Date(window.after) : now;
			if (
				!Number.isFinite(startedAt.getTime()) ||
				!Number.isFinite(after.getTime()) ||
				startedAt > now ||
				after > now ||
				after < startedAt ||
				!!window.startedAt !== !!window.after
			)
				throw new BadRequestException("Invalid desktop notification window.");
			const page = {
				startedAt: startedAt.toISOString(),
				nextAfter: new Date(
					window.startedAt
						? Math.max(startedAt.getTime(), now.getTime() - 5000)
						: now.getTime(),
				).toISOString(),
				nextAfterId: null as string | null,
				hasMore: false,
				items: [] as { id: string }[],
			};
			feeds[kind] = page;
			if (!window.startedAt) continue;
			const source =
				kind === "pendingMail"
					? Prisma.sql`SELECT "threadId" AS id, GREATEST("updatedAt", COALESCE("snoozedUntil", "updatedAt"), CASE WHEN status = 'WAITING' THEN "followUpAt" ELSE "updatedAt" END) AS at FROM "mailWork" WHERE "ownerId" = ${userId} AND (status = 'NEEDS_REPLY' OR (status = 'WAITING' AND "followUpAt" <= ${now})) AND ("snoozedUntil" IS NULL OR "snoozedUntil" <= ${now})`
					: Prisma.sql`SELECT id, COALESCE("resolvedAt", "finishedAt", "startedAt") AS at FROM "emailSendAttempt" WHERE "userId" = ${userId} AND outcome = 'REJECTED'`;
			const rows = await this.db.$queryRaw<{ id: string; at: Date }[]>(
				Prisma.sql`SELECT id, at FROM (${source}) events WHERE at >= ${startedAt} AND at <= ${now} AND (at > ${after} OR (at = ${after} AND id > ${window.afterId ?? ""})) ORDER BY at ASC, id ASC LIMIT 201`,
			);
			const candidates = rows.slice(0, 200);
			for (const row of candidates) {
				if (kind === "pendingMail") {
					const work = await this.db.mailWork.findFirst({
						where: {
							threadId: row.id,
							ownerId: userId,
							AND: [
								{
									OR: [
										{ status: "NEEDS_REPLY" },
										{ status: "WAITING", followUpAt: { lte: now } },
									],
								},
								{
									OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }],
								},
							],
							thread: { messages: { some: readableMailMessages(userId) } },
						},
						select: { threadId: true },
					});
					if (work)
						page.items.push({ id: `${row.id}:${row.at.toISOString()}` });
				} else {
					const attempt = await this.db.emailSendAttempt.findFirst({
						where: { id: row.id, userId, outcome: "REJECTED" },
						select: {
							snapshot: true,
							senderAccountId: true,
							draft: { select: MAIL_DRAFT_SOURCE_SELECT },
						},
					});
					const snapshot = readMailDraftSource(attempt?.snapshot);
					if (snapshot) snapshot.senderAccountId ??= attempt?.senderAccountId;
					if (
						attempt &&
						snapshot &&
						(await canReadSource(snapshot)) &&
						(!attempt.draft || (await canReadSource(attempt.draft)))
					)
						page.items.push({ id: `${row.id}:${row.at.toISOString()}` });
				}
			}
			const last = candidates.at(-1);
			if (rows.length > 200 && last) {
				page.nextAfter = last.at.toISOString();
				page.nextAfterId = last.id;
				page.hasMore = true;
			}
		}
		await access.assert(userId, "mail", "read");
		return {
			userId,
			preferenceVersion: preferences.version,
			unread,
			feeds,
		};
	}

	async savePreferences(input: SavePreferencesInput, userId: string) {
		const parsed = savePreferencesInput.safeParse(input);
		if (!parsed.success)
			throw new BadRequestException("Mail preference values are invalid.");
		const validated = parsed.data;
		await this.db.$transaction(async (tx) => {
			await this.lockOwner(tx, userId);
			await this.authorizeScope(tx, userId, validated.mailboxAccountId);
			const current = await tx.mailPreference.findUnique({ where: { userId } });
			this.checkVersion(current?.version ?? null, validated.expectedVersion);
			await this.validateSelections(tx, userId, validated.settings);
			const store = this.readStore(current);
			if (validated.mailboxAccountId) {
				if (
					!store.accounts[validated.mailboxAccountId] &&
					Object.keys(store.accounts).length >= 100
				)
					throw new BadRequestException(
						"Remove an unused mailbox preference before adding another.",
					);
				const previous = store.accounts[validated.mailboxAccountId] ?? {};
				const preserved: MailPreferenceOverride = {};
				for (const key of MAIL_COMPOSE_PREFERENCE_KEYS)
					if (previous[key] !== undefined)
						Object.assign(preserved, { [key]: previous[key] });
				const override = { ...preserved, ...validated.settings };
				for (const key of validated.inherit ?? []) delete override[key];
				store.accounts[validated.mailboxAccountId] = override;
			} else
				store.defaults = resolveMailPreferences(
					store.defaults,
					validated.settings,
				);
			const settings = JSON.parse(
				JSON.stringify(store),
			) as Prisma.InputJsonValue;
			if (current)
				await tx.mailPreference.update({
					where: { userId },
					data: { settings, version: { increment: 1 } },
				});
			else await tx.mailPreference.create({ data: { userId, settings } });
		});
		return this.preferences(validated, userId);
	}

	async resetAccountPreferences(
		input: { mailboxAccountId: string; expectedVersion: number | null },
		userId: string,
	) {
		await this.db.$transaction(async (tx) => {
			await this.lockOwner(tx, userId);
			await this.authorizeScope(tx, userId, input.mailboxAccountId);
			const current = await tx.mailPreference.findUnique({ where: { userId } });
			this.checkVersion(current?.version ?? null, input.expectedVersion);
			if (!current) return;
			const store = this.readStore(current);
			delete store.accounts[input.mailboxAccountId];
			await tx.mailPreference.update({
				where: { userId },
				data: {
					settings: JSON.parse(JSON.stringify(store)),
					version: { increment: 1 },
				},
			});
		});
		return this.preferences(input, userId);
	}

	async defaultTemplateForCompose(
		userId: string,
		mailboxAccountId: string | undefined,
		scenario: MailComposeScenario,
		client: Client = this.db,
	) {
		const { effective } = await this.preferences(
			{ mailboxAccountId },
			userId,
			client,
		);
		const id = effective.defaultTemplates[scenario];
		return id ? this.library.templateForUse(id, userId, client) : null;
	}

	async quickTexts(
		input: { mailboxAccountId?: string; q?: string; globalOnly?: boolean },
		userId: string,
	) {
		await this.authorizeScope(this.db, userId, input.mailboxAccountId);
		const rows = await this.db.mailQuickText.findMany({
			where: {
				userId,
				...(input.globalOnly ? { mailboxAccountId: null } : {}),
				...(input.mailboxAccountId
					? {
							OR: [
								{ mailboxAccountId: null },
								{ mailboxAccountId: input.mailboxAccountId },
							],
						}
					: {}),
				...(input.q
					? {
							AND: [
								{
									OR: [
										{ name: { contains: input.q, mode: "insensitive" } },
										{ content: { contains: input.q, mode: "insensitive" } },
									],
								},
							],
						}
					: {}),
			},
			orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
			take: 200,
		});
		return rows.map(presentQuickText);
	}

	async quickText(
		input: { id: string; mailboxAccountId?: string },
		userId: string,
	) {
		await this.authorizeScope(this.db, userId, input.mailboxAccountId);
		const row = await this.db.mailQuickText.findFirst({
			where: { id: input.id, userId },
		});
		if (
			!row ||
			(input.mailboxAccountId &&
				row.mailboxAccountId &&
				row.mailboxAccountId !== input.mailboxAccountId)
		)
			throw new NotFoundException("Quick text not found.");
		if (row.mailboxAccountId)
			await this.authorizeScope(this.db, userId, row.mailboxAccountId);
		return presentQuickText(row);
	}

	async saveQuickText(input: SaveQuickTextInput, userId: string) {
		return this.db.$transaction(async (tx) => {
			await this.lockOwner(tx, userId);
			await this.authorizeScope(
				tx,
				userId,
				input.mailboxAccountId ?? undefined,
			);
			const current = input.id
				? await tx.mailQuickText.findFirst({ where: { id: input.id, userId } })
				: null;
			if (input.id && !current)
				throw new NotFoundException("Quick text not found.");
			this.checkVersion(current?.version ?? null, input.expectedVersion);
			if (!input.content.trim())
				throw new BadRequestException("Quick text cannot be empty.");
			if (
				!current &&
				(await tx.mailQuickText.count({ where: { userId } })) >= 200
			)
				throw new BadRequestException(
					"Remove an unused quick text before adding another.",
				);
			const values = {
				name: input.name,
				content: input.content,
				mailboxAccountId: input.mailboxAccountId,
			};
			const row = current
				? await tx.mailQuickText.update({
						where: { id: current.id },
						data: { ...values, version: { increment: 1 } },
					})
				: await tx.mailQuickText.create({ data: { userId, ...values } });
			return presentQuickText(row);
		});
	}

	async removeQuickText(
		input: { id: string; expectedVersion: number },
		userId: string,
	) {
		await requireWorkspaceRole(this.db, userId);
		const current = await this.db.mailQuickText.findFirst({
			where: { id: input.id, userId },
			select: { version: true },
		});
		if (!current) throw new NotFoundException("Quick text not found.");
		const result = await this.db.mailQuickText.deleteMany({
			where: { id: input.id, userId, version: input.expectedVersion },
		});
		if (!result.count)
			throw new ConflictException(
				"Quick text changed. Reopen it before removing it.",
			);
		return { removed: true };
	}

	private readStore(
		row: { settings: unknown; updatedAt: Date } | null,
	): MailPreferenceStore {
		if (row?.settings == null)
			return { defaults: defaultMailPreferences(), accounts: {} };
		const parsed = preferenceStore.safeParse(row.settings);
		if (!parsed.success)
			throw new BadRequestException(
				"Saved mail preferences are invalid. Contact the workspace administrator.",
			);
		const { defaults, accounts } = parsed.data;
		return {
			defaults: {
				...defaults,
				desktopNewMailNotifications: desktopNewMailEnabled(
					defaults.desktopNewMailNotifications,
					row.updatedAt,
				),
			},
			accounts,
		};
	}
	private async authorizeScope(client: Client, userId: string, id?: string) {
		await requireWorkspaceRole(client, userId);
		if (
			id &&
			!(await client.mailboxAccount.findFirst({
				where: { id, userId },
				select: { id: true },
			}))
		)
			throw new NotFoundException("Mailbox account not found.");
	}
	private async lockOwner(tx: Client, userId: string) {
		await requireWorkspaceRole(tx, userId);
		await tx.$queryRaw(
			Prisma.sql`SELECT id FROM "user" WHERE id = ${userId} FOR UPDATE`,
		);
	}
	private checkVersion(current: number | null, expected: number | null) {
		if (current !== expected)
			throw new ConflictException(
				"Mail settings changed. Reload before saving.",
			);
	}
	private async validateSelections(
		client: Client,
		userId: string,
		values: MailPreferenceOverride,
	) {
		for (const id of new Set(
			Object.values(values.defaultTemplates ?? {}).filter(
				(id): id is string => id != null,
			),
		))
			await this.library.templateForUse(id, userId, client);
		const senderId = values.defaultSenderMailboxAccountId;
		if (senderId) {
			const sender = await client.mailboxAccount.findFirst({
				where: { id: senderId, userId },
				select: accountSelection,
			});
			if (!sender || !accountCanSend(sender))
				throw new BadRequestException(
					"Choose your own connected mailbox that can send mail.",
				);
		}
	}
	private async readableValues(
		client: Client,
		userId: string,
		values: ReturnType<typeof defaultMailPreferences>,
	) {
		const ids = [
			...new Set(
				Object.values(values.defaultTemplates).filter(
					(id): id is string => id != null,
				),
			),
		];
		const templates = ids.length
			? await client.mailTemplate.findMany({
					where: {
						id: { in: ids },
						OR: [{ userId, scope: "PERSONAL" }, { scope: "TEAM" }],
					},
					select: { id: true },
				})
			: [];
		const readable = new Set(templates.map((row) => row.id));
		const sender = values.defaultSenderMailboxAccountId
			? await client.mailboxAccount.findFirst({
					where: { id: values.defaultSenderMailboxAccountId, userId },
					select: accountSelection,
				})
			: null;
		return {
			...values,
			defaultSenderMailboxAccountId:
				sender && accountCanSend(sender) ? sender.id : null,
			defaultTemplates: {
				new:
					values.defaultTemplates.new &&
					readable.has(values.defaultTemplates.new)
						? values.defaultTemplates.new
						: null,
				reply:
					values.defaultTemplates.reply &&
					readable.has(values.defaultTemplates.reply)
						? values.defaultTemplates.reply
						: null,
				forward:
					values.defaultTemplates.forward &&
					readable.has(values.defaultTemplates.forward)
						? values.defaultTemplates.forward
						: null,
			},
		};
	}
}

function presentQuickText(row: {
	id: string;
	name: string;
	content: string;
	mailboxAccountId: string | null;
	version: number;
	updatedAt: Date;
}) {
	return {
		id: row.id,
		name: row.name,
		content: row.content,
		mailboxAccountId: row.mailboxAccountId,
		version: row.version,
		updatedAt: row.updatedAt.toISOString(),
	};
}
