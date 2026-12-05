import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, GoogleSyncStatus } from "@crm/db";
import type { AgentTriggerService } from "../src/agent/agent-trigger.service";
import type { ActivityStampService } from "../src/crm/activity-stamp.service";
import type {
	CalendarClient,
	EventsPage,
	EventsQuery,
} from "../src/google/calendar.client";
import { CalendarSyncService } from "../src/google/calendar-sync.service";
import type { GoogleResult } from "../src/google/google-api.client";
import type { GoogleMatchService } from "../src/google/google-match.service";
import type { GoogleTokenService } from "../src/google/google-token.service";
import { SyncStateService } from "../src/google/sync-state.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

const suffix = randomUUID().slice(0, 8);
const users = [`calendar-a-${suffix}`, `calendar-b-${suffix}`] as const;
const iCalUid = `shared-${suffix}@example.test`;
const originalStartTime = new Date("2026-11-02T09:00:00.000Z");
let pages: (query: EventsQuery) => GoogleResult<EventsPage>;
const queries: EventsQuery[] = [];

const service = new CalendarSyncService(
	db,
	{
		listEvents: async (_token: string, query: EventsQuery) => {
			queries.push(query);
			return pages(query);
		},
	} as unknown as CalendarClient,
	{
		accessTokenFor: async () => ({ outcome: "ok", accessToken: "token" }),
	} as unknown as GoogleTokenService,
	{
		internalIdentity: async () => ({
			addresses: new Set(),
			domains: new Set(),
		}),
		suppressedDomains: async () => new Set(),
		suppressedEmails: async () => new Set(),
	} as unknown as GoogleMatchService,
	new SyncStateService(db),
	{} as ActivityStampService,
	{} as AgentTriggerService,
);

const cancelled = (): GoogleResult<EventsPage> => ({
	outcome: "ok",
	data: {
		items: [
			{
				iCalUID: iCalUid,
				status: "cancelled",
				originalStartTime: { dateTime: originalStartTime.toISOString() },
			},
		],
		nextSyncToken: `sync-${randomUUID()}`,
	},
});

async function syncRow(userId: string) {
	return db.mailboxSync.findUniqueOrThrow({
		where: { userId_source: { userId, source: "calendar" } },
	});
}

beforeAll(async () => {
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.mailboxSync.create({
			data: { userId: id, source: "calendar", status: GoogleSyncStatus.IDLE },
		});
	}
	await db.calendarEvent.create({
		data: {
			iCalUid,
			originalStartTime,
			startsAt: originalStartTime,
			endsAt: new Date(originalStartTime.getTime() + 3600_000),
			status: "confirmed",
			title: "Shared meeting",
			syncs: { create: users.map((userId) => ({ userId })) },
		},
	});
});

afterAll(async () => {
	await db.calendarEvent.deleteMany({ where: { iCalUid } });
	await db.user.deleteMany({ where: { id: { in: [...users] } } });
});

describe("calendar sync with more than one account on an event", () => {
	it("removes only the cancelling account's copy and keeps the shared event", async () => {
		pages = cancelled;
		const outcome = await service.sync(await syncRow(users[0]));
		expect(outcome).toMatchObject({ status: "synced", eventsRemoved: 0 });
		const event = await db.calendarEvent.findUnique({
			where: { iCalUid_originalStartTime: { iCalUid, originalStartTime } },
			select: { title: true, syncs: { select: { userId: true } } },
		});
		expect(event).toEqual({
			title: "Shared meeting",
			syncs: [{ userId: users[1] }],
		});
	});

	it("deletes the event once the last account cancels it, and repeating that is harmless", async () => {
		pages = cancelled;
		const outcome = await service.sync(await syncRow(users[1]));
		expect(outcome).toMatchObject({ status: "synced", eventsRemoved: 1 });
		expect(await db.calendarEvent.count({ where: { iCalUid } })).toBe(0);
		const again = await service.sync(await syncRow(users[1]));
		expect(again).toMatchObject({ status: "synced", eventsRemoved: 0 });
	});

	it("saves a mid-window page cursor in the database and finishes it on the next tick", async () => {
		const userId = users[0];
		await db.mailboxSync.update({
			where: { userId_source: { userId, source: "calendar" } },
			data: { cursor: null },
		});
		queries.length = 0;
		pages = (query) => {
			const index = query.pageToken ? Number(query.pageToken.slice(5)) : 0;
			return {
				outcome: "ok",
				data:
					index < 6
						? { items: [], nextPageToken: `page-${index + 1}` }
						: { items: [], nextSyncToken: "sync-after-window" },
			};
		};
		await service.sync(await syncRow(userId));
		const midway = await syncRow(userId);
		expect(midway.status).toBe(GoogleSyncStatus.RUNNING);
		expect(JSON.parse(midway.cursor ?? "{}")).toMatchObject({
			pageToken: "page-5",
			timeMin: queries[0]?.timeMin,
			timeMax: queries[0]?.timeMax,
		});
		await service.sync(midway);
		const done = await syncRow(userId);
		expect(done.status).toBe(GoogleSyncStatus.IDLE);
		expect(done.cursor).toBe("sync-after-window");
		expect(queries.map((query) => query.pageToken ?? "start")).toEqual([
			"start",
			"page-1",
			"page-2",
			"page-3",
			"page-4",
			"page-5",
			"page-6",
		]);
	});

	it("does not overwrite a cursor another tick saved meanwhile", async () => {
		const userId = users[1];
		const stale = await syncRow(userId);
		await db.mailboxSync.update({
			where: { id: stale.id },
			data: { cursor: "sync-from-other-tick" },
		});
		pages = () => ({
			outcome: "ok",
			data: { items: [], nextSyncToken: "sync-from-stale-tick" },
		});
		await service.sync(stale);
		expect((await syncRow(userId)).cursor).toBe("sync-from-other-tick");
	});
});
