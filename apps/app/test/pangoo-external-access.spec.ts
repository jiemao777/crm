import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { EventEmitter } from "node:events";
import * as files from "node:fs/promises";
import * as https from "node:https";
import { auth, type Session } from "@crm/auth";
import { db } from "@crm/db";
import { GET, POST } from "../app/api/pangoo-external-access/route";

afterEach(() => mock.restore());

test("an upstream 401 evicts the cached Pangoo authority token", async () => {
	const env = {
		AUTH_COOKIE_PREFIX: "crm-pangoo-local",
		PANGOO_ACCESS_AUTHORITY_URL: "https://authority.test",
		PANGOO_ACCESS_AUTHORITY_CA_FILE: "fixture-ca",
	};
	const originalEnv = Object.fromEntries(
		Object.keys(env).map((key) => [key, process.env[key]]),
	);
	Object.assign(process.env, env);
	const email = "owner@example.test";
	spyOn(auth.api, "getSession").mockResolvedValue({
		user: { id: "owner" },
		session: {
			id: "expired-authority-session",
			expiresAt: new Date(Date.now() + 60000),
		},
	} as Session);
	const membership = db.member.findUnique;
	Reflect.set(db.member, "findUnique", async () => ({
		role: "owner",
		user: { email, emailVerified: true, disabledAt: null },
	}));
	spyOn(files, "readFile").mockResolvedValue(Buffer.from("fixture-ca"));

	const payloads = [
		{
			status: 200,
			body: { user: { email, emailVerified: true } },
			cookies: ["__Secure-crm-pangoo.session_token=fixture"],
		},
		{
			status: 200,
			body: {
				result: { data: { slug: "pangoo", canManageExternalAccess: true } },
			},
		},
		{ status: 401, body: {} },
	];
	const network = spyOn(https, "request").mockImplementation(
		(...args: unknown[]) => {
			const callback = args[2] as (res: EventEmitter) => void;
			const upstream = payloads.shift();
			if (!upstream)
				throw new Error("Cached authority token should have been evicted");
			const res = Object.assign(new EventEmitter(), {
				statusCode: upstream.status,
				headers: { "set-cookie": upstream.cookies },
				setEncoding: () => res,
			});
			return Object.assign(new EventEmitter(), {
				end() {
					queueMicrotask(() => {
						callback(res);
						res.emit("data", JSON.stringify(upstream.body));
						res.emit("end");
					});
				},
			}) as unknown as ReturnType<typeof https.request>;
		},
	);

	const host = "localhost:3300";
	const origin = `http://${host}`;
	const url = `${origin}/api/pangoo-external-access`;
	try {
		const login = await POST(
			new Request(url, {
				method: "POST",
				headers: { host, origin, "content-type": "application/json" },
				body: JSON.stringify({ action: "login", password: "fixture-password" }),
			}),
		);
		expect(await login.json()).toEqual({ ok: true });
		const authorityFailure = await GET(new Request(url, { headers: { host } }));
		expect(authorityFailure.status).toBe(401);
		expect(await authorityFailure.json()).toMatchObject({
			loginRequired: true,
		});
		expect(network).toHaveBeenCalledTimes(3);
		const cachedFailure = await GET(new Request(url, { headers: { host } }));
		expect(cachedFailure.status).toBe(401);
		expect(await cachedFailure.json()).toEqual({ loginRequired: true });
		expect(network).toHaveBeenCalledTimes(3);
	} finally {
		Reflect.set(db.member, "findUnique", membership);
		for (const [key, value] of Object.entries(originalEnv)) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	}
});
