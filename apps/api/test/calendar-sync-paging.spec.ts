import { describe, expect, it } from "bun:test";
import type { Db } from "@crm/db";
import { GoogleSyncStatus, type MailboxSyncModel } from "@crm/db";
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
import type { SyncStateService } from "../src/google/sync-state.service";

type Page = GoogleResult<EventsPage>;

function harness(pages: (query: EventsQuery) => Page) {
	const queries: EventsQuery[] = [];
	const writes: { method: string; args: unknown[] }[] = [];
	let cursor: string | null = null;
	const record =
		(method: string) =>
		async (...args: unknown[]) => {
			writes.push({ method, args });
			if (method === "settle") {
				const [, update, expected] = args as [
					string,
					{ cursor?: string | null },
					string | null | undefined,
				];
				if (expected !== undefined && expected !== cursor) return;
				if (update.cursor !== undefined) cursor = update.cursor;
			}
			if (method === "clearCursor") cursor = null;
			return true;
		};
	const state = {
		markRunning: record("markRunning"),
		settle: record("settle"),
		clearCursor: record("clearCursor"),
		markNeedsReconnect: record("markNeedsReconnect"),
		markRateLimited: record("markRateLimited"),
		markFailed: record("markFailed"),
	} as unknown as SyncStateService;
	const calendar = {
		listEvents: async (_token: string, query: EventsQuery) => {
			queries.push(query);
			return pages(query);
		},
	} as unknown as CalendarClient;
	const tokens = {
		accessTokenFor: async () => ({ outcome: "ok", accessToken: "token" }),
	} as unknown as GoogleTokenService;
	const match = {
		internalIdentity: async () => ({
			addresses: new Set(),
			domains: new Set(),
		}),
		suppressedDomains: async () => new Set(),
		suppressedEmails: async () => new Set(),
	} as unknown as GoogleMatchService;
	const service = new CalendarSyncService(
		{} as Db,
		calendar,
		tokens,
		match,
		state,
		{} as ActivityStampService,
		{} as AgentTriggerService,
	);
	const row = () =>
		({
			id: "sync-1",
			userId: "user-1",
			source: "calendar",
			cursor,
			autoCreate: false,
		}) as unknown as MailboxSyncModel;
	return {
		service,
		queries,
		writes,
		row,
		cursor: () => cursor,
		setCursor: (value: string | null) => {
			cursor = value;
		},
	};
}

const empty = (nextPageToken?: string, nextSyncToken?: string): Page => ({
	outcome: "ok",
	data: { items: [{ status: "confirmed" }], nextPageToken, nextSyncToken },
});

function pagedWindow(total: number) {
	return (query: EventsQuery): Page => {
		const index = query.pageToken ? Number(query.pageToken.slice(5)) : 0;
		return index + 1 < total
			? empty(`page-${index + 1}`)
			: empty(undefined, "sync-final");
	};
}

describe("calendar sync paging", () => {
	it("finishes a window longer than one tick's page budget on the next tick", async () => {
		const h = harness(pagedWindow(7));
		const first = await h.service.sync(h.row());
		expect(first.status).toBe("synced");
		expect(h.queries.length).toBe(5);
		const window = {
			timeMin: h.queries[0]?.timeMin,
			timeMax: h.queries[0]?.timeMax,
		};

		const second = await h.service.sync(h.row());
		expect(second.status).toBe("synced");
		expect(h.queries.length).toBe(7);
		expect(h.queries[5]).toMatchObject({ pageToken: "page-5", ...window });
		expect(h.queries[6]).toMatchObject({ pageToken: "page-6", ...window });
		expect(h.cursor()).toBe("sync-final");

		await h.service.sync(h.row());
		expect(h.queries[7]).toMatchObject({ syncToken: "sync-final" });
		expect(h.queries[7]?.pageToken).toBeUndefined();
	});

	it("continues an incremental change set with the same sync token", async () => {
		const h = harness((query) => {
			const index = query.pageToken ? Number(query.pageToken.slice(5)) : 0;
			return index + 1 < 6
				? empty(`page-${index + 1}`)
				: empty(undefined, "sync-next");
		});
		h.setCursor("sync-old");
		await h.service.sync(h.row());
		await h.service.sync(h.row());
		expect(h.queries.length).toBe(6);
		expect(h.queries[5]).toMatchObject({
			syncToken: "sync-old",
			pageToken: "page-5",
		});
		expect(h.cursor()).toBe("sync-next");
	});

	it("reports a mid-window tick as still running and a finished one as idle", async () => {
		const h = harness(pagedWindow(7));
		await h.service.sync(h.row());
		const settles = () =>
			h.writes
				.filter((write) => write.method === "settle")
				.map((write) => (write.args[1] as { status: string }).status);
		expect(settles()).toEqual([GoogleSyncStatus.RUNNING]);
		await h.service.sync(h.row());
		expect(settles()).toEqual([
			GoogleSyncStatus.RUNNING,
			GoogleSyncStatus.IDLE,
		]);
	});

	it("writes the cursor only over the cursor it read", async () => {
		const h = harness(pagedWindow(1));
		h.setCursor("sync-old");
		const row = h.row();
		h.setCursor("sync-concurrent");
		await h.service.sync(row);
		expect(h.cursor()).toBe("sync-concurrent");
	});

	it("restarts the window when a saved page token expires", async () => {
		let expired = true;
		const h = harness((query) => {
			if (query.pageToken === "page-5" && expired) {
				expired = false;
				return { outcome: "cursor-invalid", reason: "410 Gone" } as Page;
			}
			return pagedWindow(7)(query);
		});
		await h.service.sync(h.row());
		const reset = await h.service.sync(h.row());
		expect(reset.reason).toContain("Cursor reset");
		expect(h.cursor()).toBeNull();
		await h.service.sync(h.row());
		expect(h.queries.at(-1)?.pageToken).toBe("page-4");
	});

	it("stops on reconnect, rate limit and failure without touching the cursor", async () => {
		for (const [outcome, method] of [
			["unauthorized", "markNeedsReconnect"],
			["rate-limited", "markRateLimited"],
			["failed", "markFailed"],
		] as const) {
			const h = harness(
				() => ({ outcome, reason: outcome, retryAfterMs: 1000 }) as Page,
			);
			h.setCursor("sync-old");
			await h.service.sync(h.row());
			expect(h.writes.map((write) => write.method)).toEqual([
				"markRunning",
				method,
			]);
			expect(h.cursor()).toBe("sync-old");
		}
	});
});
