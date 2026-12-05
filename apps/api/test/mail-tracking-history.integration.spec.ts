import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { db, type Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { trackingListPageInput } from "../src/mail-automation/mail-tracking.contracts";
import { MailTrackingService } from "../src/mail-automation/mail-tracking.service";
import {
	trackingEventKey,
	trackingFilterKey,
	trackingHistoryCursor,
} from "../src/mail-automation/mail-tracking-history";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
if (
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false"
)
	throw new Error("Mail and Agent background work must be disabled.");

const run = `tracking-history-${randomUUID()}`;
const actor = `${run}-actor`;
const foreign = `${run}-foreign`;
const users = [actor, foreign];
const roleId = `${run}-role`;
const accountId = `${run}-account`;
const threadId = `${run}-thread`;
const messageId = `${run}-message`;
const draftId = `${run}-draft`;
const snapshotId = `${run}-snapshot-protected`;
const draftTrackingId = `${run}-draft-protected`;
const foreignId = `${run}-foreign-tracking`;
const stamp = new Date("2026-10-08T08:00:00.000Z");
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const service = new MailTrackingService(guarded, access);
let beforePolicy: Prisma.AccessPolicyGetPayload<object> | null = null;
let capturedPolicy = false;
let createdWorkspace = false;

const outcomes = [
	"ACCEPTED",
	"REJECTED",
	"PARTIAL",
	"UNKNOWN",
	"SUBMITTING",
	"RELEASED",
] as const;
function trackingId(index: number) {
	return `${run}-tracking-${String(index).padStart(3, "0")}`;
}
const source = {
	senderOwnerId: foreign,
	senderAccountId: accountId,
	originMessageId: messageId,
};
function rowData(
	id: string,
	createdAt: Date,
	userId = actor,
): Prisma.MailTrackingCreateManyInput {
	return {
		id,
		userId,
		attemptId: `${id}-attempt`,
		token: randomUUID(),
		recipients: [{ email: "synthetic@example.test" }],
		createdAt,
	};
}
async function grantRead(allowed: boolean) {
	await db.accessRole.update({
		where: { id: roleId },
		data: {
			grants: allowed
				? [{ resource: "mail", action: "read", scope: "own" }]
				: [],
			version: { increment: 1 },
		},
	});
}
async function accountRead(allowed: boolean) {
	await db.mailboxAccountGrant.upsert({
		where: {
			mailboxAccountId_recipientId: {
				mailboxAccountId: accountId,
				recipientId: actor,
			},
		},
		create: {
			mailboxAccountId: accountId,
			recipientId: actor,
			canRead: allowed,
			canSend: false,
			canDownload: false,
		},
		update: { canRead: allowed, version: { increment: 1 } },
	});
}
async function completeList(
	filters: Parameters<typeof service.listPage>[1] = {},
) {
	const items: Awaited<ReturnType<typeof service.listPage>>["items"] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 30; page++) {
		const result = await service.listPage(actor, {
			...filters,
			cursor,
			limit: 2,
		});
		items.push(...result.items);
		if (!result.nextCursor) return items;
		cursor = result.nextCursor;
	}
	throw new Error("Tracking history did not terminate.");
}
async function completeEvents(id: string) {
	const items: Awaited<
		ReturnType<typeof service.detailPage>
	>["events"]["items"] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 30; page++) {
		const result = await service.detailPage(actor, {
			trackingId: id,
			cursor,
			limit: 17,
		});
		items.push(...result.events.items);
		if (!result.events.nextCursor) return items;
		cursor = result.events.nextCursor;
	}
	throw new Error("Tracking events did not terminate.");
}

beforeAll(async () => {
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	capturedPolicy = true;
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		createdWorkspace = true;
		await db.organization.create({
			data: { id: WORKSPACE_ID, name: run, slug: run, createdAt: new Date() },
		});
	}
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true, version: 1 },
		update: { enabled: true },
	});
	await db.accessRole.create({
		data: {
			id: roleId,
			name: roleId,
			grants: [{ resource: "mail", action: "read", scope: "own" }],
		},
	});
	for (const userId of users) {
		await db.user.create({
			data: { id: userId, name: userId, email: `${userId}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${userId}-member`,
				userId,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId, roleIds: [roleId] } });
	}
	await db.mailboxAccount.create({
		data: {
			id: accountId,
			userId: foreign,
			provider: "ZOHO",
			email: "synthetic-source@example.test",
		},
	});
	await db.emailThread.create({
		data: {
			id: threadId,
			rootMessageId: `<${run}@example.test>`,
			subject: "Synthetic source permission",
			firstMessageAt: stamp,
			lastMessageAt: stamp,
			messageCount: 1,
			messages: {
				create: {
					id: messageId,
					rfcMessageId: `<${run}@example.test>`,
					direction: "INBOUND",
					fromEmail: "synthetic-source@example.test",
					recipients: [],
					body: "Synthetic source only",
					sentAt: stamp,
					syncs: {
						create: {
							userId: foreign,
							source: "fixture",
							mailboxAccountId: accountId,
						},
					},
				},
			},
		},
	});
}, 30000);

beforeEach(async () => {
	await grantRead(true);
	await accountRead(false);
	await db.emailSendAttempt.deleteMany({ where: { userId: { in: users } } });
	await db.emailDraft.deleteMany({ where: { userId: { in: users } } });
	await db.emailDraft.create({
		data: {
			id: draftId,
			userId: actor,
			...source,
			to: [],
			cc: [],
			bcc: [],
		},
	});
	const rows = Array.from({ length: 206 }, (_, index) =>
		rowData(
			trackingId(index),
			new Date(stamp.getTime() - Math.floor(index / 2) * 1000),
		),
	);
	rows.push(
		rowData(snapshotId, new Date(stamp.getTime() + 2000)),
		rowData(draftTrackingId, new Date(stamp.getTime() + 1000)),
		rowData(foreignId, stamp, foreign),
	);
	await db.emailSendAttempt.createMany({
		data: rows.map((row, index) => ({
			id: row.attemptId,
			userId: row.userId,
			draftId: row.id === draftTrackingId ? draftId : null,
			messageId: `<${row.id}@example.test>`,
			fromEmail: "synthetic@example.test",
			outcome: index < 200 ? "ACCEPTED" : outcomes[(index - 200) % 6],
			snapshot: {
				subject: `${row.id}-synthetic-subject`,
				...(index < 200 || row.id === snapshotId ? source : {}),
			},
		})),
	});
	await db.mailTracking.createMany({ data: rows });
	const events: Prisma.MailTrackingEventCreateManyInput[] = [];
	for (const [index, times] of [
		[200, ["04:00", "06:00"]],
		[201, ["03:30", "07:00"]],
		[203, ["04:59"]],
		[204, ["05:00"]],
	] as [number, string[]][])
		for (const [offset, time] of times.entries())
			events.push({
				id: `${run}-event-${index}-${offset}`,
				trackingId: trackingId(index),
				openedAt: new Date(`2026-10-08T${time}:00.000Z`),
				country: null,
			});
	for (let index = 0; index < 105; index++)
		events.push({
			id: `${run}-long-event-${String(index).padStart(3, "0")}`,
			trackingId: trackingId(205),
			openedAt: new Date(
				Date.parse("2026-10-08T06:30:00.000Z") - Math.floor(index / 2) * 1000,
			),
			country: "Synthetic",
		});
	events.push({
		id: `${run}-foreign-event`,
		trackingId: foreignId,
		openedAt: stamp,
	});
	await db.mailTrackingEvent.createMany({ data: events });
	await db.mailTracking.update({
		where: { id: trackingId(205) },
		data: { openCount: 105 },
	});
	await db.mailTracking.update({
		where: { id: trackingId(202) },
		data: { openCount: 999 },
	});
}, 30000);

afterAll(async () => {
	await db.emailSendAttempt.deleteMany({ where: { userId: { in: users } } });
	await db.emailDraft.deleteMany({ where: { userId: { in: users } } });
	await db.emailThread.deleteMany({ where: { id: threadId } });
	await db.mailboxAccount.deleteMany({ where: { id: accountId } });
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	if (capturedPolicy) {
		if (beforePolicy)
			await db.accessPolicy.upsert({
				where: { id: WORKSPACE_ID },
				create: beforePolicy,
				update: beforePolicy,
			});
		else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	}
	if (
		createdWorkspace &&
		!(await db.member.count({ where: { organizationId: WORKSPACE_ID } }))
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	expect(
		await db.mailTracking.count({ where: { userId: { in: users } } }),
	).toBe(0);
	expect(
		await db.mailTrackingEvent.count({
			where: { id: { startsWith: run } },
		}),
	).toBe(0);
	expect(
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
	).toBe(0);
	expect(await db.user.count({ where: { id: { in: users } } })).toBe(0);
	expect(await db.accessRole.count({ where: { id: roleId } })).toBe(0);
	if (capturedPolicy)
		expect(
			await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		).toEqual(beforePolicy);
	await db.$disconnect();
}, 30000);

describe("tracking history pagination and current source permissions", () => {
	it("preserves legacy shapes and continues beyond a full unreadable scan budget", async () => {
		expect(await service.list(actor)).toEqual([]);
		const first = await service.listPage(actor, {});
		expect(first.items).toEqual([]);
		expect(first.nextCursor).toBeString();
		const items = await completeList();
		const expected = await db.mailTracking.findMany({
			where: {
				id: {
					in: Array.from({ length: 6 }, (_, index) => trackingId(index + 200)),
				},
			},
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			select: { id: true },
		});
		expect(items.map((row) => row.id)).toEqual(expected.map((row) => row.id));
		expect(new Set(items.map((row) => row.id)).size).toBe(6);
		expect(items.every((row) => !Object.hasOwn(row, "snapshot"))).toBe(true);
		const detail = await service.detail(actor, trackingId(205));
		expect(Array.isArray(detail.events)).toBe(true);
		expect(detail.events).toHaveLength(100);
	});
	it("walks all event history with stable tied timestamps instead of stopping at one hundred", async () => {
		const events = await completeEvents(trackingId(205));
		const expected = await db.mailTrackingEvent.findMany({
			where: { trackingId: trackingId(205) },
			orderBy: [{ openedAt: "desc" }, { id: "desc" }],
			select: { id: true },
		});
		expect(events.map((event) => event.id)).toEqual(
			expected.map((event) => event.id),
		);
		expect(events).toHaveLength(105);
		expect(new Set(events.map((event) => event.id)).size).toBe(105);
		expect(events.every((event) => !Object.hasOwn(event, "clientHash"))).toBe(
			true,
		);
	});
	it("filters actual events using inclusive UTC start and exclusive end with the SMTP outcome", async () => {
		const between = await completeList({
			openedAfter: "2026-10-08T04:00:00Z",
			openedBefore: "2026-10-08T05:00:00Z",
		});
		expect(between.map((row) => row.id).sort()).toEqual(
			[trackingId(200), trackingId(203)].sort(),
		);
		const accepted = await completeList({
			opened: "OPENED",
			outcome: "ACCEPTED",
			openedAfter: "2026-10-08T04:00:00Z",
			openedBefore: "2026-10-08T05:00:00Z",
		});
		expect(accepted.map((row) => row.id)).toEqual([trackingId(200)]);
		const unopened = await completeList({ opened: "UNOPENED" });
		expect(unopened.map((row) => row.id)).toEqual([trackingId(202)]);
		for (const [offset, outcome] of outcomes.entries()) {
			const items = await completeList({ outcome });
			expect(items.map((row) => row.id)).toEqual([trackingId(offset + 200)]);
		}
		await expect(
			service.listPage(actor, {
				opened: "UNOPENED",
				openedAfter: "2026-10-08T04:00:00Z",
			}),
		).rejects.toThrow();
	});
	it("rejects foreign, deleted, tampered and filter-mismatched list cursors without revealing a row", async () => {
		const input = trackingListPageInput.parse({});
		const key = trackingFilterKey(actor, input);
		const first = await service.listPage(actor, input);
		if (!first.nextCursor) throw new Error("Missing scan continuation.");
		const unknown = trackingHistoryCursor({ id: "unknown" }, stamp, key);
		const foreignCursor = trackingHistoryCursor({ id: foreignId }, stamp, key);
		const tampered = first.nextCursor.replace(/^[^|]+/, stamp.toISOString());
		for (const cursor of [unknown, foreignCursor, tampered, "malformed"]) {
			await expect(service.listPage(actor, { cursor })).rejects.toBeInstanceOf(
				BadRequestException,
			);
			await expect(service.listPage(actor, { cursor })).rejects.toThrow(
				"Tracking history cursor is unavailable. Refresh history.",
			);
		}
		await expect(
			service.listPage(actor, { cursor: first.nextCursor, opened: "OPENED" }),
		).rejects.toBeInstanceOf(BadRequestException);
		const boundaryId = first.nextCursor.split("|")[1];
		await db.mailTracking.delete({ where: { id: boundaryId } });
		await expect(
			service.listPage(actor, { cursor: first.nextCursor }),
		).rejects.toBeInstanceOf(BadRequestException);
	});
	it("rejects another record's event cursor and stale or foreign event anchors", async () => {
		const first = await service.detailPage(actor, {
			trackingId: trackingId(205),
		});
		if (!first.events.nextCursor)
			throw new Error("Missing event continuation.");
		await expect(
			service.detailPage(actor, {
				trackingId: trackingId(200),
				cursor: first.events.nextCursor,
			}),
		).rejects.toBeInstanceOf(BadRequestException);
		const key = trackingEventKey(actor, trackingId(205));
		for (const id of ["unknown", `${run}-foreign-event`]) {
			await expect(
				service.detailPage(actor, {
					trackingId: trackingId(205),
					cursor: trackingHistoryCursor({ id }, stamp, key),
				}),
			).rejects.toThrow(
				"Tracking event cursor is unavailable. Refresh history.",
			);
		}
		const boundaryId = first.events.nextCursor.split("|")[1];
		await db.mailTrackingEvent.delete({ where: { id: boundaryId } });
		await expect(
			service.detailPage(actor, {
				trackingId: trackingId(205),
				cursor: first.events.nextCursor,
			}),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			service.detailPage(actor, { trackingId: foreignId }),
		).rejects.toBeInstanceOf(NotFoundException);
	});
	it("uses fresh global permissions even when called under a previously allowed request context", async () => {
		const old = await access.requestContext(
			actor,
			"mailAutomation.trackingListPage",
			false,
		);
		if (!old) throw new Error("Fine-grained context required.");
		await grantRead(false);
		await expect(
			withAccess(old, () => service.listPage(actor, {})),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			withAccess(old, () =>
				service.detailPage(actor, { trackingId: trackingId(205) }),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			withAccess(old, () => service.list(actor)),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			withAccess(old, () => service.detail(actor, trackingId(205))),
		).rejects.toBeInstanceOf(ForbiddenException);
	});
	it("rechecks snapshot and legacy draft sources on every page after account access is revoked", async () => {
		await accountRead(true);
		const old = await access.requestContext(
			actor,
			"mailAutomation.trackingListPage",
			false,
		);
		if (!old) throw new Error("Fine-grained context required.");
		for (const id of [snapshotId, draftTrackingId])
			expect((await service.detailPage(actor, { trackingId: id })).id).toBe(id);
		const before = await withAccess(old, () => service.listPage(actor, {}));
		expect(before.items.some((row) => row.id === snapshotId)).toBe(true);
		expect(before.items.some((row) => row.id === draftTrackingId)).toBe(true);
		await accountRead(false);
		for (const id of [snapshotId, draftTrackingId]) {
			await expect(
				withAccess(old, () => service.detailPage(actor, { trackingId: id })),
			).rejects.toBeInstanceOf(NotFoundException);
			await expect(
				withAccess(old, () => service.detail(actor, id)),
			).rejects.toBeInstanceOf(NotFoundException);
		}
		const after = await withAccess(old, () => service.listPage(actor, {}));
		expect(
			after.items.some((row) => [snapshotId, draftTrackingId].includes(row.id)),
		).toBe(false);
		expect((await completeList()).map((row) => row.id)).toHaveLength(6);
	});
	it("keeps an existing continuation stable while a newer record is inserted", async () => {
		const first = await service.listPage(actor, {});
		if (!first.nextCursor) throw new Error("Missing scan continuation.");
		const row = rowData(`${run}-newer`, new Date(stamp.getTime() + 5000));
		await db.emailSendAttempt.create({
			data: {
				id: row.attemptId,
				userId: actor,
				messageId: `<${row.id}@example.test>`,
				snapshot: { subject: "Synthetic newly inserted" },
				outcome: "ACCEPTED",
			},
		});
		await db.mailTracking.create({ data: row });
		const next = await service.listPage(actor, { cursor: first.nextCursor });
		expect(next.items.some((item) => item.id === row.id)).toBe(false);
		expect(next.items).toHaveLength(6);
		expect((await service.listPage(actor, {})).items[0]?.id).toBe(row.id);
	});
});
