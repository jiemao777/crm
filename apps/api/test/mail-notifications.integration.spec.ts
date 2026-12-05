import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { defaultMailPreferences } from "@crm/db/mail-preferences";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { mailNotificationInput } from "../src/mail-settings/mail-settings.contracts";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";

import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
if (
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false"
)
	throw new Error(
		"Mail and Agent background work must be disabled for notification tests.",
	);
const run = `mail-notifications-${randomUUID()}`;
const actor = `${run}-actor`;
const foreign = `${run}-foreign`;
const outsider = `${run}-outsider`;
const users = [actor, foreign, outsider];
const roleId = `${run}-reader`;
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const service = new MailSettingsService(
	guarded,
	new MailLibraryService(guarded),
);
const threads: string[] = [];
let primary = "";
let secondary = "";
let foreignAccount = "";
let disabled = "";
let personalFolder = "";
let createdWorkspace = false;
let policy: { enabled: boolean; version: number } | null = null;

const window = () => {
	const at = new Date(Date.now() - 60_000).toISOString();
	return { startedAt: at, after: at };
};
async function reminders(
	input: { startedAt?: string; after?: string; afterId?: string },
	userId = actor,
) {
	const context = await access.requestContext(
		userId,
		"mailSettings.notifications",
		false,
	);
	if (!context)
		throw new Error("The notification fixture requires real access scopes.");
	return withAccess(context, () => service.notifications(input, userId));
}
async function mail(
	options: {
		owner?: string;
		accountId?: string;
		inbox?: boolean;
		source?: string;
		sentAt?: Date;
		messageCreatedAt?: Date;
		copyCreatedAt?: Date;
		isRead?: boolean;
		direction?: "INBOUND" | "OUTBOUND";
		muted?: boolean;
		archived?: boolean;
		personalRead?: boolean;
		deleted?: boolean;
		personalDeleted?: boolean;
		folder?: boolean;
	} = {},
) {
	const owner = options.owner ?? actor;
	const accountId = options.accountId ?? primary;
	const stamp = new Date(Date.now() - 1000);
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: `${run}-${randomUUID()}@example.test`,
			firstMessageAt: stamp,
			lastMessageAt: stamp,
			messageCount: 1,
		},
	});
	threads.push(thread.id);
	return db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: `${run}-${randomUUID()}@example.test`,
			syncedByUserId: owner,
			direction: options.direction ?? "INBOUND",
			fromEmail: "buyer@example.test",
			fromName: "Buyer",
			recipients: [{ email: `${owner}@example.test`, kind: "to" }],
			subject: "Private customer quote",
			body: "Private body must not enter reminder feed",
			sentAt: options.sentAt ?? stamp,
			createdAt: options.messageCreatedAt ?? stamp,
			isRead: options.isRead ?? false,
			deletedAt: options.deleted ? stamp : null,
			syncs: {
				create: {
					userId: owner,
					mailboxAccountId: accountId,
					inbox: options.inbox ?? true,
					source: options.source ?? `zoho:${accountId}`,
					createdAt: options.copyCreatedAt ?? stamp,
				},
			},
			...(options.muted ||
			options.archived ||
			options.personalRead !== undefined ||
			options.personalDeleted ||
			options.folder
				? {
						personalStates: {
							create: {
								userId: owner,
								isRead: options.personalRead ?? false,
								starred: false,
								notificationsMuted: options.muted ?? false,
								archivedAt: options.archived ? stamp : null,
								deletedAt: options.personalDeleted ? stamp : null,
								folderId: options.folder ? personalFolder : null,
							},
						},
					}
				: {}),
		},
	});
}

beforeAll(async () => {
	const workspace = await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (!workspace) {
		createdWorkspace = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Notification fixture",
				slug: "notification-fixture",
				createdAt: new Date(),
			},
		});
	}
	policy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	for (const userId of users) {
		await db.user.create({
			data: { id: userId, name: userId, email: `${userId}@example.test` },
		});
		if (userId !== outsider)
			await db.member.create({
				data: {
					id: `${run}-member-${userId}`,
					userId,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			});
	}
	await db.accessRole.create({
		data: {
			id: roleId,
			name: roleId,
			grants: [{ resource: "mail", action: "read", scope: "own" }],
		},
	});
	for (const userId of [actor, foreign])
		await db.accessMember.create({ data: { userId, roleIds: [roleId] } });
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	for (const [label, userId, enabled] of [
		["primary", actor, true],
		["secondary", actor, true],
		["foreign", foreign, true],
		["disabled", actor, false],
	] as const) {
		const account = await db.mailboxAccount.create({
			data: {
				userId,
				provider: "IMAP",
				email: `${run}-${label}@example.test`,
				enabled,
			},
		});
		if (label === "primary") primary = account.id;
		else if (label === "secondary") secondary = account.id;
		else if (label === "foreign") foreignAccount = account.id;
		else disabled = account.id;
	}
	await db.mailboxAccountGrant.create({
		data: {
			mailboxAccountId: foreignAccount,
			recipientId: actor,
			canRead: true,
		},
	});
	personalFolder = (
		await db.mailFolder.create({
			data: { userId: actor, name: "Notification exclusions" },
		})
	).id;
});

beforeEach(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	threads.length = 0;
	await db.mailPreference.upsert({
		where: { userId: actor },
		create: {
			userId: actor,
			settings: {
				defaults: defaultMailPreferences(),
				accounts: { [secondary]: { newMailNotifications: false } },
			},
		},
		update: {
			settings: {
				defaults: defaultMailPreferences(),
				accounts: { [secondary]: { newMailNotifications: false } },
			},
			version: { increment: 1 },
		},
	});
});

afterAll(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	if (policy)
		await db.accessPolicy.update({ where: { id: WORKSPACE_ID }, data: policy });
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (
		createdWorkspace &&
		(await db.member.count({ where: { organizationId: WORKSPACE_ID } })) === 0
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	expect(
		await db.emailThread.count({
			where: { rootMessageId: { startsWith: run } },
		}),
	).toBe(0);
	expect(await db.user.count({ where: { id: { in: users } } })).toBe(0);
});

describe("owned new mail reminder feed", () => {
	it("returns an empty server baseline without flooding existing messages", async () => {
		await mail();
		const initial = await reminders({});
		expect(initial.items).toEqual([]);
		expect(initial.startedAt).toBe(initial.checkedAt);
		expect(initial.nextAfter).toBe(initial.checkedAt);
		expect(
			(
				await reminders({
					startedAt: initial.startedAt,
					after: initial.nextAfter,
				})
			).items,
		).toEqual([]);
		expect(initial.preferenceVersion).toBe(
			(await db.mailPreference.findUniqueOrThrow({ where: { userId: actor } }))
				.version,
		);
	});

	it("returns only fresh own unread provider inbox copies and applies account overrides", async () => {
		const own = await mail();
		await mail({ owner: foreign, accountId: foreignAccount });
		await mail({ accountId: secondary });
		await mail({ accountId: disabled });
		await mail({ inbox: false });
		await mail({ source: `import:${primary}` });
		await mail({ isRead: true });
		await mail({ muted: true });
		await mail({ archived: true });
		await mail({ deleted: true });
		await mail({ personalDeleted: true });
		await mail({ folder: true });
		await mail({ personalRead: true });
		await mail({ direction: "OUTBOUND" });
		await mail({ sentAt: new Date(Date.now() - 120_000) });
		const personalUnread = await mail({ isRead: true, personalRead: false });
		const result = await reminders(window());
		expect(new Set(result.items.map((row) => row.id))).toEqual(
			new Set([own.id, personalUnread.id]),
		);
		expect(Object.keys(result.items[0] ?? {}).sort()).toEqual([
			"fromEmail",
			"fromName",
			"id",
			"subject",
			"threadId",
		]);
	});

	it("lets an enabled account override disabled personal defaults", async () => {
		await db.mailPreference.update({
			where: { userId: actor },
			data: {
				settings: {
					defaults: {
						...defaultMailPreferences(),
						newMailNotifications: false,
					},
					accounts: { [secondary]: { newMailNotifications: true } },
				},
			},
		});
		await mail();
		const allowed = await mail({ accountId: secondary });
		const result = await reminders(window());
		expect(result.items.map((row) => row.id)).toEqual([allowed.id]);
		await db.mailPreference.update({
			where: { userId: actor },
			data: {
				settings: {
					defaults: {
						...defaultMailPreferences(),
						newMailNotifications: false,
					},
					accounts: {},
				},
				version: { increment: 1 },
			},
		});
		const off = await reminders(window());
		expect(off.items).toEqual([]);
		expect(off.preferenceVersion).toBe((result.preferenceVersion ?? 0) + 1);
	});

	it("uses the actor's new copy timestamp when another user's global message already exists", async () => {
		const own = await mail({
			owner: foreign,
			accountId: foreignAccount,
			messageCreatedAt: new Date(Date.now() - 120_000),
			copyCreatedAt: new Date(Date.now() - 120_000),
		});
		expect((await reminders(window())).items).toEqual([]);
		await db.emailMessageSync.create({
			data: {
				messageId: own.id,
				userId: actor,
				mailboxAccountId: primary,
				source: `zoho:${primary}`,
				inbox: true,
				createdAt: new Date(Date.now() - 1000),
			},
		});
		const result = await reminders(window());
		expect(result.items.map((row) => row.id)).toEqual([own.id]);
	});

	it("continues more than fifty copies sharing a timestamp without losing their tail", async () => {
		const input = window();
		const sameTime = new Date(Date.now() - 1000);
		const ids: string[] = [];
		for (let index = 0; index < 55; index++)
			ids.push((await mail({ copyCreatedAt: sameTime })).id);
		const first = await reminders(input);
		expect(first.items).toHaveLength(50);
		expect(first.hasMore).toBe(true);
		expect(first.nextAfterId).toBeTruthy();
		const second = await reminders({
			startedAt: first.startedAt,
			after: first.nextAfter,
			afterId: first.nextAfterId ?? undefined,
		});
		expect(second.items).toHaveLength(5);
		expect(second.hasMore).toBe(false);
		expect(
			new Set([...first.items, ...second.items].map((row) => row.id)),
		).toEqual(new Set(ids));
	});

	it("rejects a revoked mail role before returning reminder content", async () => {
		await mail();
		const context = await access.requestContext(
			actor,
			"mailSettings.notifications",
			false,
		);
		if (!context)
			throw new Error("Expected a live notification access context.");
		await db.accessMember.update({
			where: { userId: actor },
			data: { roleIds: [] },
		});
		try {
			await expect(
				withAccess(context, () => service.notifications(window(), actor)),
			).rejects.toBeInstanceOf(ForbiddenException);
		} finally {
			await db.accessMember.update({
				where: { userId: actor },
				data: { roleIds: [roleId] },
			});
		}
	});
	it("rejects malformed windows and cursors without returning reminder content", async () => {
		const now = new Date().toISOString();
		for (const input of [
			{ startedAt: now },
			{ after: now },
			{ afterId: "orphan" },
			{ startedAt: now, after: now, afterId: "x".repeat(101) },
		])
			expect(mailNotificationInput.safeParse(input).success).toBe(false);
		for (const input of [
			{ startedAt: "invalid", after: now },
			{ startedAt: now, after: new Date(Date.now() - 60_000).toISOString() },
			{ startedAt: now, after: new Date(Date.now() + 60_000).toISOString() },
		])
			await expect(reminders(input)).rejects.toBeInstanceOf(
				BadRequestException,
			);
	});
	it("excludes a readable shared account and rejects nonmembers or disabled actors", async () => {
		const shared = await mail({ owner: foreign, accountId: foreignAccount });
		expect((await reminders(window())).items).toEqual([]);
		expect(
			(await reminders(window(), foreign)).items.map((row) => row.id),
		).toEqual([shared.id]);
		await expect(
			service.notifications(window(), outsider),
		).rejects.toBeInstanceOf(ForbiddenException);
		await db.user.update({
			where: { id: actor },
			data: { disabledAt: new Date() },
		});
		try {
			await expect(
				service.notifications(window(), actor),
			).rejects.toBeInstanceOf(ForbiddenException);
		} finally {
			await db.user.update({
				where: { id: actor },
				data: { disabledAt: null },
			});
		}
	});
});
