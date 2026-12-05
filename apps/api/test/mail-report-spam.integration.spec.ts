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
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { reportMailSpamInput } from "../src/mail-organization/mail-organization.contracts";
import { MailOrganizationService } from "../src/mail-organization/mail-organization.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const run = `mail-report-spam-${randomUUID()}`;
const actor = `${run}-actor`;
const other = `${run}-other`;
const reader = `${run}-reader`;
const users = [actor, other, reader];
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const service = new MailOrganizationService(guarded, access);
const threads: string[] = [];
let workspaceCreated = false;
let previousPolicy: { enabled: boolean; version: number } | null = null;
let readerRole = "";
let actorAccount = "";
let otherAccount = "";

async function report(
	userId: string,
	messageIds: string[],
	blockSender = true,
) {
	const context = await access.requestContext(
		userId,
		"mailOrganization.reportSpam",
		true,
	);
	const operation = () =>
		service.reportSpam(
			userId,
			reportMailSpamInput.parse({ messageIds, blockSender }),
		);
	return context ? withAccess(context, operation) : operation();
}
async function incoming(owner = actor, fromEmail = "SPAM@EXAMPLE.test") {
	const sentAt = new Date("2026-10-08T00:00:00Z");
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: `${run}-${randomUUID()}@example.test`,
			firstMessageAt: sentAt,
			lastMessageAt: sentAt,
			messageCount: 1,
		},
	});
	threads.push(thread.id);
	return db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: `${run}-${randomUUID()}@example.test`,
			syncedByUserId: owner,
			direction: "INBOUND",
			fromEmail,
			recipients: [{ email: `${owner}@example.test`, kind: "to" }],
			body: "Synthetic spam",
			sentAt,
			starred: true,
			syncs: {
				create: {
					userId: owner,
					source: "fixture",
					mailboxAccountId: owner === actor ? actorAccount : otherAccount,
				},
			},
		},
	});
}
beforeAll(async () => {
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		workspaceCreated = true;
		await db.organization.create({
			data: { id: WORKSPACE_ID, name: run, slug: run, createdAt: new Date() },
		});
	}
	previousPolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	readerRole = (
		await db.accessRole.create({
			data: {
				name: `${run}-reader`,
				grants: [{ resource: "mail", action: "read", scope: "own" }],
			},
		})
	).id;
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === reader ? "member" : "owner",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({
			data: { userId: id, roleIds: id === reader ? [readerRole] : [] },
		});
	}
	actorAccount = (
		await db.mailboxAccount.create({
			data: { userId: actor, provider: "IMAP", email: `${actor}@example.test` },
		})
	).id;
	otherAccount = (
		await db.mailboxAccount.create({
			data: { userId: other, provider: "IMAP", email: `${other}@example.test` },
		})
	).id;
});
beforeEach(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	await db.mailBlacklist.deleteMany({ where: { userId: { in: users } } });
	await db.mailboxAccountGrant.deleteMany({
		where: { recipientId: { in: users } },
	});
});
afterAll(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: readerRole } });
	if (previousPolicy)
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: previousPolicy,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (
		workspaceCreated &&
		(await db.member.count({ where: { organizationId: WORKSPACE_ID } })) === 0
	)
		await db.organization.delete({ where: { id: WORKSPACE_ID } });
	expect(
		await db.mailBlacklist.count({ where: { userId: { in: users } } }),
	).toBe(0);
	expect(
		await db.mailPersonalState.count({ where: { userId: { in: users } } }),
	).toBe(0);
});

describe("personal spam reporting", () => {
	it("rejects read-only actors and unreadable selections without partial writes", async () => {
		const own = await incoming();
		const hidden = await incoming(other);
		await expect(report(reader, [own.id])).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await expect(report(actor, [own.id, hidden.id])).rejects.toBeInstanceOf(
			NotFoundException,
		);
		expect(await db.mailPersonalState.count({ where: { userId: actor } })).toBe(
			0,
		);
		expect(await db.mailBlacklist.count({ where: { userId: actor } })).toBe(0);
	});
	it("normalizes and deduplicates actual senders while changing only personal state", async () => {
		const first = await incoming();
		const second = await incoming(actor, "spam@example.test");
		const result = await report(actor, [first.id, first.id, second.id]);
		expect(result).toEqual({
			reportedCount: 2,
			blockedAddresses: ["spam@example.test"],
		});
		const states = await db.mailPersonalState.findMany({
			where: { userId: actor },
		});
		expect(states).toHaveLength(2);
		expect(
			states.every(
				(state) =>
					state.deletedAt !== null && state.notificationsMuted && state.starred,
			),
		).toBe(true);
		expect(
			await db.emailMessage.findUniqueOrThrow({ where: { id: first.id } }),
		).toEqual(first);
		expect(
			await db.emailMessage.findUniqueOrThrow({ where: { id: second.id } }),
		).toEqual(second);
		await report(actor, [first.id]);
		expect(await db.mailBlacklist.count({ where: { userId: actor } })).toBe(1);
		expect(await db.mailPersonalState.count({ where: { userId: other } })).toBe(
			0,
		);
	});
	it("keeps reports on shared messages personal and permits reporting without blocking", async () => {
		const message = await incoming(other);
		await db.mailboxAccountGrant.create({
			data: {
				mailboxAccountId: otherAccount,
				recipientId: actor,
				canRead: true,
			},
		});
		const result = await report(actor, [message.id], false);
		expect(result).toEqual({ reportedCount: 1, blockedAddresses: [] });
		expect(
			await db.mailBlacklist.count({ where: { userId: { in: users } } }),
		).toBe(0);
		expect(
			await db.mailPersonalState.count({
				where: {
					userId: actor,
					messageId: message.id,
					notificationsMuted: true,
					deletedAt: { not: null },
				},
			}),
		).toBe(1);
		expect(await db.mailPersonalState.count({ where: { userId: other } })).toBe(
			0,
		);
		expect(
			await db.emailMessage.findUniqueOrThrow({ where: { id: message.id } }),
		).toEqual(message);
	});
	it("makes address blocks global to the actor's mailboxes without duplicate unique keys", async () => {
		const message = await incoming();
		const scoped = await db.mailBlacklist.create({
			data: {
				userId: actor,
				kind: "ADDRESS",
				value: "spam@example.test",
				mailboxAccountId: actorAccount,
			},
		});
		await db.mailBlacklist.create({
			data: {
				userId: other,
				kind: "ADDRESS",
				value: "spam@example.test",
				mailboxAccountId: otherAccount,
			},
		});
		await report(actor, [message.id]);
		const converted = await db.mailBlacklist.findUniqueOrThrow({
			where: { id: scoped.id },
		});
		expect(converted.mailboxAccountId).toBeNull();
		expect(converted.version).toBe(scoped.version + 1);
		await report(actor, [message.id]);
		expect(
			(await db.mailBlacklist.findUniqueOrThrow({ where: { id: scoped.id } }))
				.version,
		).toBe(converted.version);
		expect(await db.mailBlacklist.count({ where: { userId: actor } })).toBe(1);
		expect(
			(await db.mailBlacklist.findFirstOrThrow({ where: { userId: other } }))
				.mailboxAccountId,
		).toBe(otherAccount);
	});
	it("rolls back personal changes when a sender is invalid or the personal blacklist quota is full", async () => {
		const invalid = await incoming(actor, "invalid sender");
		await expect(report(actor, [invalid.id])).rejects.toBeInstanceOf(
			BadRequestException,
		);
		const message = await incoming();
		await db.mailBlacklist.createMany({
			data: Array.from({ length: 2000 }, (_, index) => ({
				userId: actor,
				kind: "ADDRESS",
				value: `fixture-${index}@example.test`,
			})),
		});
		await expect(report(actor, [message.id])).rejects.toBeInstanceOf(
			BadRequestException,
		);
		expect(await db.mailPersonalState.count({ where: { userId: actor } })).toBe(
			0,
		);
		expect(await db.mailBlacklist.count({ where: { userId: actor } })).toBe(
			2000,
		);
	});
});
