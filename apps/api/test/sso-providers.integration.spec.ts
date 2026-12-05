import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { HttpException } from "@nestjs/common";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

const discoveryRequests: string[] = [];
const idp = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	fetch(request) {
		const url = new URL(request.url);
		discoveryRequests.push(url.pathname);
		const origin = `${url.protocol}//${url.host}`;
		const document = (issuer: string) =>
			Response.json({
				issuer,
				authorization_endpoint: `${origin}/authorize`,
				token_endpoint: `${origin}/token`,
				jwks_uri: `${origin}/jwks`,
				userinfo_endpoint: `${origin}/userinfo`,
				token_endpoint_auth_methods_supported: ["client_secret_post"],
				scopes_supported: ["openid", "email", "profile"],
			});
		if (url.pathname === "/good/.well-known/openid-configuration")
			return document(`${origin}/good`);
		if (url.pathname === "/mismatch/.well-known/openid-configuration")
			return document(`${origin}/someone-else`);
		if (url.pathname === "/incomplete/.well-known/openid-configuration")
			return Response.json({ issuer: `${origin}/incomplete` });
		return new Response("missing", { status: 404 });
	},
});
const idpOrigin = `http://127.0.0.1:${idp.port}`;
const closed = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	fetch: () => new Response(""),
});
const closedOrigin = `http://127.0.0.1:${closed.port}`;
closed.stop(true);

process.env.APP_URL = `http://localhost:3000,${idpOrigin},${closedOrigin}`;
process.env.ALLOWED_SIGN_IN = "sso-fixture.test";

const { auth, WORKSPACE_ID } = await import("@crm/auth");
const { db } = await import("@crm/db");
const { hashPassword } = await import("better-auth/crypto");
const { SsoService } = await import("../src/sso/sso.service");
const context = await auth.$context;
for (const origin of [idpOrigin, closedOrigin])
	if (!context.isTrustedOrigin(`${origin}/`))
		context.trustedOrigins.push(origin);
const appOrigin = context.trustedOrigins[0] ?? "http://localhost:3000";

const suffix = randomUUID().slice(0, 8);
const password = `Fixture-${randomUUID()}`;
const people = {
	owner: { id: `sso-owner-${suffix}`, role: "owner" },
	admin: { id: `sso-admin-${suffix}`, role: "admin" },
	member: { id: `sso-member-${suffix}`, role: "member" },
} as const;
type Person = keyof typeof people;
const headers = {} as Record<Person, Headers>;
const sso = new SsoService(db);
const secret = `client-secret-${randomUUID()}`;
const input = (providerId: string, issuer: string) => ({
	providerId,
	issuer,
	domain: "https://Acme.example/ , subsidiary.example",
	clientId: `client-${suffix}-WXYZ`,
	clientSecret: secret,
});

async function signIn(person: Person) {
	const response = await auth.api.signInEmail({
		body: { email: `${people[person].id}@sso-fixture.test`, password },
		asResponse: true,
	});
	expect(response.status).toBe(200);
	const cookie = response.headers
		.getSetCookie()
		.map((value) => value.split(";")[0])
		.join("; ");
	return new Headers({ cookie, origin: appOrigin });
}

async function failure(run: () => Promise<unknown>) {
	try {
		await run();
	} catch (error) {
		expect(error).toBeInstanceOf(HttpException);
		const http = error as HttpException;
		return { status: http.getStatus(), message: http.message };
	}
	throw new Error("Expected the call to fail");
}

async function providerRows() {
	return db.ssoProvider.findMany({
		where: { organizationId: WORKSPACE_ID },
		orderBy: { providerId: "asc" },
	});
}

beforeAll(async () => {
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			name: "SSO fixture",
			slug: "sso-fixture",
			createdAt: new Date(),
		},
	});
	const hash = await hashPassword(password);
	for (const person of Object.keys(people) as Person[]) {
		const { id, role } = people[person];
		await db.user.create({
			data: {
				id,
				name: `SSO ${person}`,
				email: `${id}@sso-fixture.test`,
				emailVerified: true,
			},
		});
		await db.account.create({
			data: {
				id: `${id}-credential`,
				accountId: id,
				userId: id,
				providerId: "credential",
				password: hash,
				updatedAt: new Date(),
			},
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				organizationId: WORKSPACE_ID,
				userId: id,
				role,
				createdAt: new Date(),
			},
		});
	}
	for (const person of Object.keys(people) as Person[])
		headers[person] = await signIn(person);
});

afterAll(() => {
	idp.stop(true);
});

describe("SSO provider management against Better Auth", () => {
	it("registers an OIDC provider from the issuer's discovery document", async () => {
		const provider = await sso.register(
			people.owner.id,
			headers.owner,
			input("okta-fixture", `${idpOrigin}/good`),
		);
		expect(provider).toEqual({
			providerId: "okta-fixture",
			name: expect.any(String),
			type: "oidc",
			issuer: `${idpOrigin}/good`,
			domains: ["acme.example", "subsidiary.example"],
			clientIdLastFour: "WXYZ",
			callbackURL: expect.stringContaining("okta-fixture"),
		});
		expect(JSON.stringify(provider)).not.toContain(secret);
		expect(discoveryRequests).toContain(
			"/good/.well-known/openid-configuration",
		);

		const [row] = await providerRows();
		const config = JSON.parse(row?.oidcConfig ?? "{}");
		expect(config).toMatchObject({
			clientId: `client-${suffix}-WXYZ`,
			pkce: true,
			authorizationEndpoint: `${idpOrigin}/authorize`,
			tokenEndpoint: `${idpOrigin}/token`,
			jwksEndpoint: `${idpOrigin}/jwks`,
		});
		expect(row?.domain).toBe("acme.example,subsidiary.example");
	});

	it("reads the saved provider back through list, search and sign-in options", async () => {
		const list = await sso.list({
			q: "",
			sort: "providerId",
			dir: "asc",
			page: 1,
			pageSize: 25,
		});
		expect(list.total).toBe(1);
		expect(list.rows[0]?.providerId).toBe("okta-fixture");
		expect(JSON.stringify(list)).not.toContain(secret);
		const searched = await sso.list({
			q: "SUBSIDIARY",
			sort: "providerId",
			dir: "asc",
			page: 1,
			pageSize: 25,
		});
		expect(searched.rows.map((row) => row.providerId)).toEqual([
			"okta-fixture",
		]);
		const options = await sso.signInOptions();
		expect(options.providers).toEqual([
			{ providerId: "okta-fixture", name: expect.any(String) },
		]);
		expect(JSON.stringify(options)).not.toContain("WXYZ");
	});

	it("refuses a duplicate provider id without replacing the saved one", async () => {
		const before = await providerRows();
		const result = await failure(() =>
			sso.register(people.admin.id, headers.admin, {
				...input("okta-fixture", `${idpOrigin}/good`),
				clientId: "other-ABCD",
			}),
		);
		expect(result.status).toBeGreaterThanOrEqual(400);
		expect(result.status).toBeLessThan(500);
		expect(await providerRows()).toEqual(before);
	});

	it("refuses issuers that are untrusted, mismatched, incomplete or unreachable and saves nothing", async () => {
		const cases = [
			["untrusted", "https://idp.sso-fixture.invalid"],
			["mismatch", `${idpOrigin}/mismatch`],
			["incomplete", `${idpOrigin}/incomplete`],
			["missing", `${idpOrigin}/missing`],
			["unreachable", `${closedOrigin}/good`],
		] as const;
		const outcomes: Record<string, { status: number; message: string }> = {};
		for (const [providerId, issuer] of cases)
			outcomes[providerId] = await failure(() =>
				sso.register(people.owner.id, headers.owner, input(providerId, issuer)),
			);
		for (const [providerId] of cases) {
			expect(outcomes[providerId]?.status).toBeGreaterThanOrEqual(400);
			expect(outcomes[providerId]?.message ?? "").not.toContain(secret);
		}
		expect((await providerRows()).map((row) => row.providerId)).toEqual([
			"okta-fixture",
		]);
		console.log(JSON.stringify({ ssoFailureOutcomes: outcomes }));
	});

	it("refuses a member before Better Auth is called, and a demoted admin on the next request", async () => {
		const requests = discoveryRequests.length;
		const member = await failure(() =>
			sso.register(
				people.member.id,
				headers.member,
				input("member-fixture", `${idpOrigin}/good`),
			),
		);
		expect(member.status).toBe(403);
		expect(discoveryRequests.length).toBe(requests);
		expect(
			(
				await failure(() =>
					sso.remove(people.member.id, headers.member, {
						providerId: "okta-fixture",
					}),
				)
			).status,
		).toBe(403);

		await db.member.update({
			where: { id: `${people.admin.id}-member` },
			data: { role: "member" },
		});
		expect(
			(
				await failure(() =>
					sso.remove(people.admin.id, headers.admin, {
						providerId: "okta-fixture",
					}),
				)
			).status,
		).toBe(403);
		expect((await sso.settings(people.admin.id)).canConfigure).toBe(false);
		await db.member.update({
			where: { id: `${people.admin.id}-member` },
			data: { role: "admin" },
		});
		expect((await providerRows()).length).toBe(1);
	});

	it("lets an admin remove the provider, and reports a missing one as not found", async () => {
		expect(
			await sso.remove(people.admin.id, headers.admin, {
				providerId: "okta-fixture",
			}),
		).toEqual({ providerId: "okta-fixture" });
		expect(await providerRows()).toEqual([]);
		expect((await sso.signInOptions()).providers).toEqual([]);
		const missing = await failure(() =>
			sso.remove(people.admin.id, headers.admin, {
				providerId: "okta-fixture",
			}),
		);
		expect(missing.status).toBe(404);
	});

	it("can register the same provider id again after removal", async () => {
		const provider = await sso.register(
			people.admin.id,
			headers.admin,
			input("okta-fixture", `${idpOrigin}/good`),
		);
		expect(provider.providerId).toBe("okta-fixture");
		expect((await providerRows()).length).toBe(1);
	});
});
