import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("./access.mjs", import.meta.url), "utf8");
const origin = "https://crm.pangoogroup.com";
const cookie = "__Secure-crm-pangoo.session_token=test-session";
const user = { id: "member", email: "member@example.test", emailVerified: true };

function gateway() {
	let checkStatus = 200;
	let calls = 0;
	let handle;
	const context = {
		SQL: class { constructor() { return async () => [{ id: user.id }]; } },
		process: { env: { PILOT_ACCESS_DATABASE_URL: "test" } },
		Bun: { serve: ({ fetch }) => { handle = fetch; } },
		Response, URL, URLSearchParams, AbortSignal,
		setInterval: () => ({ unref() {} }),
		fetch: async (url) => {
			if (url.endsWith("/sign-in/email")) return Response.json({ user }, { headers: { "set-cookie": cookie } });
			calls++;
			await new Promise(resolve => setImmediate(resolve));
			return Response.json({ user, session: { userId: user.id, expiresAt: new Date(Date.now() + 60000).toISOString() } }, { status: checkStatus, headers: { "x-retry-after": "4" } });
		},
	};
	vm.runInNewContext(source.replace('import { SQL } from "bun";', ""), context);
	const check = () => handle(new Request(origin + "/check", { headers: { cookie, "x-forwarded-method": "GET", accept: "text/html" } }));
	const login = () => handle(new Request(origin + "/_pangoo/login", { method: "POST", headers: { origin }, body: new URLSearchParams({ email: user.email, password: "test" }) }));
	return { check, login, calls: () => calls, status: value => { checkStatus = value; } };
}

test("concurrent checks share a pending verification and the next request checks again", async () => {
	const gate = gateway();
	const burst = await Promise.all(Array.from({ length: 12 }, gate.check));
	assert.ok(burst.every(r => r.status === 204));
	assert.equal(gate.calls(), 1);
	gate.status(401);
	assert.equal((await gate.check()).status, 303);
	assert.equal(gate.calls(), 2);
});

test("a busy verifier returns a retryable response on login and navigation", async () => {
	const gate = gateway();
	gate.status(429);
	for (const request of [gate.login, gate.check]) {
		const result = await request();
		assert.equal(result.status, 429);
		assert.equal(result.headers.get("retry-after"), "4");
		assert.equal(result.headers.has("set-cookie"), false);
		assert.equal(result.headers.has("x-pangoo-verified-cookie"), false);
	}
	gate.status(500);
	assert.equal((await gate.check()).status, 503);
	gate.status(200);
	assert.equal((await gate.login()).status, 303);
});
