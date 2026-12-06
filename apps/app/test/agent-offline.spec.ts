import { afterEach, describe, expect, it } from "bun:test";
import type { SessionStreamEvent } from "eve/client";
import { probeAgent } from "../lib/agent-health";
import { agentAvailable, loadThread } from "../lib/agent-session";
import { translate } from "../lib/i18n-core";

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

describe("offline session hydration", () => {
	it("localizes the offline notice and reconnect action in all three UI languages", () => {
		expect(translate("zh", "chat.offline")).toContain("离线");
		expect(translate("en", "chat.offline")).toContain("offline");
		expect(translate("zh-Hant", "chat.offline")).toBe(
			"AI 助手暫時離線，已停止自動重連。已儲存的會話仍可查看。",
		);
		expect(translate("zh-Hant", "chat.reconnect")).toBe("重新連接");
	});
	it("makes one stream attempt rather than reconnecting to an unavailable Agent", async () => {
		let attempts = 0;
		globalThis.fetch = (async (url) => {
			if (String(url) === "/api/agent/health")
				return Response.json({ available: true });
			attempts += 1;
			return Response.json(
				{ error: "The research agent is not reachable." },
				{ status: 502 },
			);
		}) as typeof fetch;
		const thread = await loadThread(
			"offline-session",
			{},
			[],
			AbortSignal.timeout(1500),
		);
		expect(thread.status).toBe("offline");
		expect(attempts).toBe(1);
	});

	it("does not request a stream when the availability probe reports offline", async () => {
		const urls: string[] = [];
		globalThis.fetch = (async (url) => {
			urls.push(String(url));
			return Response.json({ available: false });
		}) as typeof fetch;
		const archive = [
			{
				type: "session.started",
				data: {},
				meta: {
					at: new Date().toISOString(),
					endOfLine: true,
					position: { line: 0, index: 0 },
				},
			},
		] as unknown as SessionStreamEvent[];
		const thread = await loadThread("offline-session", {}, archive);
		expect(thread).toEqual({ status: "offline", events: archive });
		expect(urls).toEqual(["/api/agent/health"]);
	});

	it("keeps the complete online prefix and the SDK cursor", async () => {
		const at = new Date().toISOString();
		const lines = [
			{ at, facts: [{ type: "session.started", data: {} }] },
			{ at, facts: [{ type: "turn.started", data: { turnId: "t1" } }] },
			{
				at,
				facts: [
					{
						type: "turn.settled",
						data: { turnId: "t1", outcome: "completed" },
					},
				],
			},
		];
		globalThis.fetch = (async (url) => {
			if (String(url) === "/api/agent/health")
				return Response.json({ available: true });
			return new Response(
				`${lines.map((line) => JSON.stringify(line)).join("\n")}\n`,
				{
					headers: {
						"content-type": "application/x-ndjson",
						"x-eve-stream-version": "27",
						"x-eve-stream-format": "ndjson",
						"x-eve-stream-tail-index": "2",
					},
				},
			);
		}) as typeof fetch;
		const thread = await loadThread("online-session", {});
		expect(thread.status).toBe("ready");
		if (thread.status !== "ready") throw new Error("expected a ready thread");
		expect(thread.events.map((event) => event.type)).toEqual([
			"session.started",
			"turn.started",
			"turn.settled",
		]);
		expect(thread.session.sessionId).toBe("online-session");
		expect(thread.session.streamIndex).toBe(3);
	});

	it("does not accept an unrecognized availability response", async () => {
		globalThis.fetch = (async () =>
			Response.json({ status: "ready" })) as unknown as typeof fetch;
		await expect(agentAvailable()).rejects.toThrow(
			"Invalid Agent availability response",
		);
	});
});

describe("authenticated server-side Agent health probe", () => {
	it("reports a stopped Agent as unavailable after one request", async () => {
		let attempts = 0;
		globalThis.fetch = (async () => {
			attempts += 1;
			throw new TypeError("fetch failed");
		}) as unknown as typeof fetch;
		expect(await probeAgent("http://agent.invalid", "fixture-token")).toBe(
			false,
		);
		expect(attempts).toBe(1);
	});

	it("requires the installed eve health contract and never follows redirects", async () => {
		let init: RequestInit | undefined;
		globalThis.fetch = (async (_url, options) => {
			init = options;
			return Response.json({
				ok: true,
				status: "ready",
				workflowId: "fixture",
			});
		}) as typeof fetch;
		expect(await probeAgent("http://agent.invalid", "fixture-token")).toBe(
			true,
		);
		expect(init?.redirect).toBe("error");
		expect(init?.cache).toBe("no-store");
		expect(init?.headers).toEqual({ authorization: "Bearer fixture-token" });
	});

	for (const status of [401, 403, 500, 502, 503]) {
		it(`does not call HTTP ${status} healthy`, async () => {
			globalThis.fetch = (async () =>
				Response.json(
					{ ok: true, status: "ready", workflowId: "fixture" },
					{ status },
				)) as unknown as typeof fetch;
			expect(await probeAgent("http://agent.invalid", "fixture-token")).toBe(
				false,
			);
		});
	}

	it("does not call arbitrary HTTP 200 JSON healthy", async () => {
		globalThis.fetch = (async () =>
			Response.json({ status: "ok" })) as unknown as typeof fetch;
		expect(await probeAgent("http://agent.invalid", "fixture-token")).toBe(
			false,
		);
	});
});
