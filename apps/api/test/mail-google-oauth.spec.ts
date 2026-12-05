import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { Db } from "@crm/db";
import {
	BadRequestException,
	ForbiddenException,
	ServiceUnavailableException,
} from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { AccessService } from "../src/access/access.service";
import type { EnvironmentVariables } from "../src/config/env.validation";
import { GoogleTokenService } from "../src/google/google-token.service";
import {
	GOOGLE_MAIL_PROVIDER_ID,
	MailGoogleOAuthService,
} from "../src/mail-accounts/mail-google-oauth.service";
import { ZohoCredentialsService } from "../src/zoho/zoho-credentials.service";

afterEach(() => mock.restore());
const returnUrl = "http://localhost:3200/ingcho/settings/mail-accounts";
const gmailScope = "https://www.googleapis.com/auth/gmail.readonly";
function fixture(configured = true) {
	spyOn(AccessService.prototype, "assert").mockResolvedValue({
		enabled: true,
	} as never);
	const values: Record<string, string> = {
		APP_URL: "http://localhost:3200",
		API_URL: "http://localhost:3001",
		CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
		...(configured
			? {
					GOOGLE_CLIENT_ID: "synthetic-client",
					GOOGLE_CLIENT_SECRET: "synthetic-secret",
				}
			: {}),
	};
	const config = { get: (key: string) => values[key] } as ConfigService<
		EnvironmentVariables,
		true
	>;
	const credentials = new ZohoCredentialsService(config);
	const states = new Map<
		string,
		{ id: string; identifier: string; value: string; expiresAt: Date }
	>();
	const accounts: Record<string, unknown>[] = [];
	const mailboxes: Record<string, unknown>[] = [];
	const syncs: Record<string, unknown>[] = [];
	const audits: unknown[] = [];
	const matches = (
		row: Record<string, unknown>,
		where: Record<string, unknown>,
	) => Object.entries(where).every(([key, value]) => row[key] === value);
	const database = {
		session: {
			count: async ({ where }: { where: { userId: string; id: string } }) =>
				where.id.startsWith(where.userId) ? 1 : 0,
		},
		verification: {
			create: async ({
				data,
			}: {
				data: {
					id: string;
					identifier: string;
					value: string;
					expiresAt: Date;
				};
			}) => {
				states.set(data.identifier, data);
				return data;
			},
			findFirst: async ({ where }: { where: { identifier: string } }) =>
				states.get(where.identifier) ?? null,
			deleteMany: async ({ where }: { where: { id: string } }) => {
				const row = [...states.values()].find((state) => state.id === where.id);
				if (!row) return { count: 0 };
				states.delete(row.identifier);
				return { count: 1 };
			},
		},
		account: {
			findFirst: async ({ where }: { where: Record<string, unknown> }) =>
				accounts.find((row) => matches(row, where)) ?? null,
			create: async ({ data }: { data: Record<string, unknown> }) => {
				const row = { ...data, updatedAt: new Date() };
				accounts.push(row);
				return row;
			},
			update: async ({
				where,
				data,
			}: {
				where: Record<string, unknown>;
				data: Record<string, unknown>;
			}) => {
				const row = accounts.find((candidate) => matches(candidate, where));
				if (!row) throw new Error("Missing synthetic credential");
				Object.assign(row, data, { updatedAt: new Date() });
				return row;
			},
			updateMany: async ({
				where,
				data,
			}: {
				where: Record<string, unknown>;
				data: Record<string, unknown>;
			}) => {
				const row = accounts.find((candidate) => matches(candidate, where));
				if (!row) return { count: 0 };
				Object.assign(row, data, { updatedAt: new Date() });
				return { count: 1 };
			},
		},
		mailboxAccount: {
			findFirst: async ({ where }: { where: Record<string, unknown> }) =>
				mailboxes.find((row) => matches(row, where)) ?? null,
			findUnique: async ({
				where,
			}: {
				where: { userId_provider_email: Record<string, unknown> };
			}) =>
				mailboxes.find((row) => matches(row, where.userId_provider_email)) ??
				null,
			create: async ({ data }: { data: Record<string, unknown> }) => {
				const row = {
					id: `mailbox-${mailboxes.length}`,
					enabled: true,
					version: 0,
					...data,
				};
				mailboxes.push(row);
				return row;
			},
			update: async ({
				where,
				data,
			}: {
				where: Record<string, unknown>;
				data: Record<string, unknown>;
			}) => {
				const row = mailboxes.find((candidate) => matches(candidate, where));
				if (!row) throw new Error("Missing synthetic mailbox");
				Object.assign(row, data, { version: Number(row.version) + 1 });
				return row;
			},
		},
		mailboxSync: {
			findFirst: async ({ where }: { where: Record<string, unknown> }) =>
				syncs.find((row) => matches(row, where)) ?? null,
			create: async ({ data }: { data: Record<string, unknown> }) => {
				syncs.push(data);
				return data;
			},
		},
		accessAudit: {
			create: async ({ data }: { data: unknown }) => {
				audits.push(data);
				return data;
			},
		},
		$queryRaw: async () => [],
		$transaction: async (operation: (tx: unknown) => unknown) =>
			operation(database),
	} as unknown as Db;
	const calls: { url: string; body: URLSearchParams | null }[] = [];
	const network = spyOn(globalThis, "fetch").mockImplementation(
		Object.assign(
			async (
				request: Parameters<typeof fetch>[0],
				options?: Parameters<typeof fetch>[1],
			) => {
				const url = String(request);
				const body =
					options?.body instanceof URLSearchParams ? options.body : null;
				calls.push({ url, body });
				if (url === "https://oauth2.googleapis.com/token") {
					const identity =
						body?.get("code") ??
						body?.get("refresh_token")?.replace("refresh-", "") ??
						"a";
					return Response.json({
						access_token: `token-${identity}`,
						refresh_token: `refresh-${identity}`,
						expires_in: 3600,
						scope: `openid email ${gmailScope}`,
						token_type: "Bearer",
					});
				}
				if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
					const identity =
						new Headers(options?.headers)
							.get("authorization")
							?.replace("Bearer token-", "") ?? "a";
					return Response.json({
						sub: `subject-${identity}`,
						email: `${identity}@gmail.example.test`,
						email_verified: true,
					});
				}
				throw new Error("Unexpected network operation in synthetic OAuth test");
			},
			{ preconnect: () => {} },
		),
	);
	const service = new MailGoogleOAuthService(database, config, credentials);
	const start = async (accountId?: string) =>
		new URL(
			(await service.start("actor", "actor-session", { returnUrl, accountId }))
				.authorizationUrl,
		).searchParams.get("state") ?? "";
	return {
		database,
		service,
		credentials,
		states,
		accounts,
		mailboxes,
		syncs,
		audits,
		calls,
		network,
		start,
	};
}

describe("independent Gmail mailbox OAuth", () => {
	test("missing keys remove the capability without network or state writes", async () => {
		const f = fixture(false);
		expect(f.service.status().configured).toBe(false);
		await expect(f.start()).rejects.toBeInstanceOf(ServiceUnavailableException);
		expect(f.states.size).toBe(0);
		expect(f.network).not.toHaveBeenCalled();
	});
	test("authorization is read-only with S256 and encrypted, session-bound state", async () => {
		const f = fixture();
		const url = new URL(
			(await f.service.start("actor", "actor-session", { returnUrl }))
				.authorizationUrl,
		);
		expect(url.searchParams.get("scope")).toBe(`openid email ${gmailScope}`);
		expect(url.searchParams.get("code_challenge_method")).toBe("S256");
		expect(url.searchParams.get("redirect_uri")).toBe(
			"http://localhost:3001/api/mail-accounts/google/callback",
		);
		const stored = [...f.states.values()][0];
		expect(stored?.value).not.toContain("actor-session");
		expect(
			JSON.parse(f.credentials.decrypt(stored?.value ?? "")).sessionId,
		).toBe("actor-session");
		expect(f.network).not.toHaveBeenCalled();
	});
	test("other sessions cannot consume authorization and a replay cannot exchange another code", async () => {
		const f = fixture();
		const state = await f.start();
		await expect(
			f.service.complete("actor", "actor-other", { state, code: "a" }),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(f.states.size).toBe(1);
		const result = await f.service.complete("actor", "actor-session", {
			state,
			code: "a",
		});
		expect(result.redirectUrl).toBe(`${returnUrl}?mailGoogle=connected`);
		await expect(
			f.service.complete("actor", "actor-session", { state, code: "b" }),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(f.calls).toHaveLength(2);
	});
	test("malformed query shape and untrusted redirects fail before exchange", async () => {
		const f = fixture();
		await expect(
			f.service.start("actor", "actor-session", {
				returnUrl: "https://untrusted.example/ingcho/settings/mail-accounts",
			}),
		).rejects.toBeInstanceOf(BadRequestException);
		const state = await f.start();
		await expect(
			f.service.complete("actor", "actor-session", {
				state,
				code: ["a"] as never,
			}),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(f.states.size).toBe(1);
		expect(f.network).not.toHaveBeenCalled();
	});
	test("expired state and cancellation perform no Google request", async () => {
		const f = fixture();
		const state = await f.start();
		const stored = [...f.states.values()][0];
		if (stored) stored.expiresAt = new Date(0);
		await expect(
			f.service.complete("actor", "actor-session", { state, code: "a" }),
		).rejects.toBeInstanceOf(BadRequestException);
		const second = await f.start();
		expect(
			(
				await f.service.complete("actor", "actor-session", {
					state: second,
					error: "access_denied",
				})
			).redirectUrl,
		).toBe(`${returnUrl}?mailGoogle=canceled`);
		expect(f.accounts).toHaveLength(0);
		expect(f.network).not.toHaveBeenCalled();
	});
	test("two distinct Gmail identities create independent, encrypted read-only credentials", async () => {
		const f = fixture();
		for (const code of ["a", "b"])
			await f.service.complete("actor", "actor-session", {
				state: await f.start(),
				code,
			});
		expect(f.mailboxes.map((row) => row.email)).toEqual([
			"a@gmail.example.test",
			"b@gmail.example.test",
		]);
		expect(
			f.accounts.every((row) => row.providerId === GOOGLE_MAIL_PROVIDER_ID),
		).toBe(true);
		expect(
			f.accounts.map((row) => f.credentials.decrypt(String(row.accessToken))),
		).toEqual(["token-a", "token-b"]);
		expect(f.mailboxes.every((row) => row.legacyDefault === false)).toBe(true);
		expect(f.syncs.map((row) => row.source)).toEqual([
			"gmail:mailbox-0",
			"gmail:mailbox-1",
		]);
		expect(f.audits).toHaveLength(2);
	});
	test("a reconnect to another email does not replace the selected mailbox", async () => {
		const f = fixture();
		await f.service.complete("actor", "actor-session", {
			state: await f.start(),
			code: "a",
		});
		const state = await f.start("mailbox-0");
		expect(
			(await f.service.complete("actor", "actor-session", { state, code: "b" }))
				.redirectUrl,
		).toBe(`${returnUrl}?mailGoogle=failed`);
		expect(f.accounts).toHaveLength(1);
		expect(f.mailboxes[0]?.email).toBe("a@gmail.example.test");
	});
	test("selected google-mail tokens refresh outside Better Auth's login token path", async () => {
		const f = fixture();
		await f.service.complete("actor", "actor-session", {
			state: await f.start(),
			code: "a",
		});
		const account = f.accounts[0];
		if (!account) throw new Error("Missing synthetic credential");
		account.accessTokenExpiresAt = new Date(0);
		const tokens = new GoogleTokenService(f.database, f.service);
		expect(
			await tokens.accessTokenFor("actor", "gmail", String(account.id)),
		).toEqual({ outcome: "ok", accessToken: "token-a" });
		expect(f.calls.at(-1)?.body?.get("grant_type")).toBe("refresh_token");
		expect(f.credentials.decrypt(String(account.refreshToken))).toBe(
			"refresh-a",
		);
	});
});
