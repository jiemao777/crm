import { afterEach, expect, mock, spyOn, test } from "bun:test";
import type { Session } from "@crm/auth";
import { GET as api } from "../app/api/[...path]/route";
import { GET as eve } from "../app/eve/v1/[...path]/route";
import * as sessions from "../lib/session";

afterEach(() => mock.restore());

test("API and Eve proxies suppress upstream details for rejected fetches and upstream 502s", async () => {
	const original = process.env.AGENT_BRIDGE_SECRET;
	process.env.AGENT_BRIDGE_SECRET = "bridge-unit-key";
	spyOn(sessions, "getSession").mockResolvedValue({
		user: { id: "rep", email: "rep@example.test", name: "Rep" },
	} as Session);
	spyOn(console, "error").mockImplementation(() => {});
	const upstream = spyOn(globalThis, "fetch");
	const privateDetail = "http://internal-host.test:3001/connect";
	try {
		for (const [proxy, path, error] of [
			[api, "/api/example", "The API is temporarily unavailable."],
			[eve, "/eve/v1/session/test", "The research agent is not reachable."],
		] as const) {
			upstream.mockRejectedValueOnce(new Error(privateDetail));
			upstream.mockResolvedValueOnce(
				new Response(privateDetail, { status: 502 }),
			);
			for (let index = 0; index < 2; index++) {
				const response = await proxy(new Request(`http://app.test${path}`));
				expect(response.status).toBe(502);
				expect(await response.json()).toEqual({ error });
			}
		}
	} finally {
		if (original === undefined) delete process.env.AGENT_BRIDGE_SECRET;
		else process.env.AGENT_BRIDGE_SECRET = original;
	}
});
