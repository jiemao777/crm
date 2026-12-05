import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	mock,
	spyOn,
	test,
} from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { RESOURCE_ACTIONS } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import type { EnvironmentVariables } from "../src/config/env.validation";
import { GoogleTokenService } from "../src/google/google-token.service";
import { assertMailboxAccount } from "../src/mail-accounts/mail-account-access";
import { MailGoogleOAuthService } from "../src/mail-accounts/mail-google-oauth.service";
import { ZohoCredentialsService } from "../src/zoho/zoho-credentials.service";

import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const isolated = true;
const suite = describe;
const namespace = `google-mail-${randomUUID()}`;
const actorId = `${namespace}-actor`;
const readerId = `${namespace}-reader`;
const users = [actorId, readerId];
const roleId = `${namespace}-role`;
const readonlyRoleId = `${namespace}-readonly-role`;
const oldLoginId = `${namespace}-login`;
const stateIdentifiers = new Set<string>();
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
let priorPolicy: { enabled: boolean; version: number } | null;
const config = {
	get: (key: string) =>
		({
			APP_URL: "http://localhost:3200",
			API_URL: "http://localhost:3001",
			GOOGLE_CLIENT_ID: "synthetic-client",
			GOOGLE_CLIENT_SECRET: "synthetic-secret",
			CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 12).toString("base64"),
		})[key as "APP_URL"],
} as ConfigService<EnvironmentVariables, true>;
const credentials = new ZohoCredentialsService(config);
const oauth = new MailGoogleOAuthService(guarded, config, credentials);
const tokens = new GoogleTokenService(guarded, oauth);
const returnUrl = "http://localhost:3200/ingcho/settings/mail-accounts";
const roleScope = async <T>(userId: string, operation: () => Promise<T>) => {
	const context = await access.requestContext(
		userId,
		"mailAccounts.startGoogle",
		true,
	);
	if (!context)
		throw new Error(
			"The isolated OAuth fixture requires the real access guard.",
		);
	return withAccess(context, operation);
};
async function start(accountId?: string) {
	const result = await roleScope(actorId, () =>
		oauth.start(actorId, `${actorId}-session`, { returnUrl, accountId }),
	);
	const state = new URL(result.authorizationUrl).searchParams.get("state");
	if (!state) throw new Error("Missing fixture OAuth state");
	stateIdentifiers.add(
		`google-mail:${createHash("sha256").update(state).digest("hex")}`,
	);
	return state;
}
function mockGoogle() {
	return spyOn(globalThis, "fetch").mockImplementation(
		Object.assign(
			async (
				request: Parameters<typeof fetch>[0],
				options?: Parameters<typeof fetch>[1],
			) => {
				const url = String(request);
				if (url === "https://oauth2.googleapis.com/token") {
					const body =
						options?.body instanceof URLSearchParams ? options.body : null;
					const identity =
						body?.get("code") ??
						body?.get("refresh_token")?.replace("refresh-", "") ??
						"missing";
					return Response.json({
						access_token: `token-${identity}`,
						refresh_token: `refresh-${identity}`,
						expires_in: 3600,
						scope:
							"openid email https://www.googleapis.com/auth/gmail.readonly",
					});
				}
				if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
					const identity =
						new Headers(options?.headers)
							.get("authorization")
							?.replace("Bearer token-", "") ?? "missing";
					return Response.json({
						sub: `${namespace}-subject-${identity}`,
						email: `${identity}-${namespace}@example.test`,
						email_verified: true,
					});
				}
				throw new Error(
					"Unexpected external request in dedicated Gmail OAuth fixture",
				);
			},
			{ preconnect: () => {} },
		),
	);
}

beforeAll(async () => {
	if (!isolated) return;
	priorPolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			name: "Isolated workspace",
			slug: "ingcho",
			createdAt: new Date(),
		},
		update: {},
	});
	await db.accessRole.create({
		data: {
			id: roleId,
			name: roleId,
			grants: RESOURCE_ACTIONS.mail.map((action) => ({
				resource: "mail",
				action,
				scope: "own",
			})),
		},
	});
	await db.accessRole.create({
		data: {
			id: readonlyRoleId,
			name: readonlyRoleId,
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
		await db.accessMember.create({
			data: { userId, roleIds: [roleId] },
		});
		await db.session.create({
			data: {
				id: `${userId}-session`,
				userId,
				token: `${userId}-synthetic-session-token`,
				expiresAt: new Date(Date.now() + 3_600_000),
			},
		});
	}
	await db.account.create({
		data: {
			id: oldLoginId,
			userId: actorId,
			providerId: "google",
			accountId: `${namespace}-login-subject`,
			accessToken: "legacy-login-token",
			refreshToken: "legacy-login-refresh",
			scope: "openid,email",
		},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
});
afterEach(() => mock.restore());
afterAll(async () => {
	if (!isolated) return;
	await db.verification.deleteMany({
		where: { identifier: { in: [...stateIdentifiers] } },
	});
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMailboxGrant.deleteMany({
		where: { OR: [{ ownerId: { in: users } }, { recipientId: { in: users } }] },
	});
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({
		where: { id: { in: [roleId, readonlyRoleId] } },
	});
	if (priorPolicy)
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: priorPolicy,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
});

suite("guarded independent Gmail OAuth", () => {
	test("losing mail configuration permission prevents completion without consuming state", async () => {
		const network = mockGoogle();
		const state = await start();
		await db.accessMember.update({
			where: { userId: actorId },
			data: { roleIds: [readonlyRoleId] },
		});
		try {
			await expect(
				roleScope(actorId, () =>
					oauth.complete(actorId, `${actorId}-session`, { state, code: "a" }),
				),
			).rejects.toBeInstanceOf(ForbiddenException);
			expect(network).not.toHaveBeenCalled();
		} finally {
			await db.accessMember.update({
				where: { userId: actorId },
				data: { roleIds: [roleId] },
			});
		}
		expect(
			(
				await roleScope(actorId, () =>
					oauth.complete(actorId, `${actorId}-session`, {
						state,
						error: "access_denied",
					}),
				)
			).redirectUrl,
		).toContain("mailGoogle=canceled");
	});
	test("two mailbox identities preserve CRM login and receive no inherited owner grant", async () => {
		const network = mockGoogle();
		await db.accessMailboxGrant.create({
			data: {
				ownerId: actorId,
				recipientId: readerId,
				canRead: true,
				canDownload: true,
				canSend: true,
			},
		});
		for (const code of ["a", "b"])
			expect(
				(
					await roleScope(actorId, async () =>
						oauth.complete(actorId, `${actorId}-session`, {
							state: await start(),
							code,
						}),
					)
				).redirectUrl,
			).toContain("mailGoogle=connected");
		const mailboxes = await db.mailboxAccount.findMany({
			where: { userId: actorId },
			orderBy: { email: "asc" },
		});
		expect(mailboxes).toHaveLength(2);
		expect(
			mailboxes.every(
				(account) =>
					!account.legacyDefault &&
					account.smtpHost === null &&
					account.enabled,
			),
		).toBe(true);
		expect(
			(await db.account.findUniqueOrThrow({ where: { id: oldLoginId } }))
				.accessToken,
		).toBe("legacy-login-token");
		expect(
			(await db.user.findUniqueOrThrow({ where: { id: actorId } })).email,
		).toBe(`${actorId}@example.test`);
		for (const mailbox of mailboxes) {
			await expect(
				roleScope(readerId, () =>
					assertMailboxAccount(guarded, readerId, mailbox.id, "read"),
				),
			).rejects.toThrow();
			await expect(
				roleScope(actorId, () =>
					assertMailboxAccount(guarded, actorId, mailbox.id, "send"),
				),
			).rejects.toBeInstanceOf(ForbiddenException);
		}
		expect(network).toHaveBeenCalledTimes(4);
	});
	test("real sessions and permissions prevent another actor from consuming state", async () => {
		const network = mockGoogle();
		const state = await start();
		await expect(
			roleScope(readerId, () =>
				oauth.complete(readerId, `${readerId}-session`, { state, code: "a" }),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(network).not.toHaveBeenCalled();
		expect(
			(
				await roleScope(actorId, () =>
					oauth.complete(actorId, `${actorId}-session`, {
						state,
						error: "access_denied",
					}),
				)
			).redirectUrl,
		).toContain("mailGoogle=canceled");
		await expect(
			roleScope(actorId, () =>
				oauth.complete(actorId, `${actorId}-session`, { state, code: "a" }),
			),
		).rejects.toThrow();
	});
	test("reconnecting a legacy account preserves its cursor and explicit grant tombstone", async () => {
		mockGoogle();
		const legacyId = `${namespace}-legacy-mailbox`;
		await db.mailboxAccount.create({
			data: {
				id: legacyId,
				userId: actorId,
				provider: "GMAIL",
				email: `c-${namespace}@example.test`,
				oauthAccountId: oldLoginId,
				legacyDefault: true,
			},
		});
		await db.mailboxSync.create({
			data: {
				userId: actorId,
				source: "gmail",
				mailboxAccountId: legacyId,
				cursor: "123",
			},
		});
		await db.mailboxAccountGrant.create({
			data: {
				mailboxAccountId: legacyId,
				recipientId: readerId,
				canRead: false,
				version: 9,
			},
		});
		expect(
			(
				await roleScope(actorId, async () =>
					oauth.complete(actorId, `${actorId}-session`, {
						state: await start(legacyId),
						code: "c",
					}),
				)
			).redirectUrl,
		).toContain("mailGoogle=connected");
		const account = await db.mailboxAccount.findUniqueOrThrow({
			where: { id: legacyId },
			include: { oauthAccount: true },
		});
		expect(account.legacyDefault).toBe(true);
		expect(account.oauthAccount?.providerId).toBe("google-mail");
		expect(
			(
				await db.mailboxSync.findUniqueOrThrow({
					where: { userId_source: { userId: actorId, source: "gmail" } },
				})
			).cursor,
		).toBe("123");
		expect(
			(
				await db.mailboxAccountGrant.findUniqueOrThrow({
					where: {
						mailboxAccountId_recipientId: {
							mailboxAccountId: legacyId,
							recipientId: readerId,
						},
					},
				})
			).version,
		).toBe(9);
		await expect(
			roleScope(readerId, () =>
				assertMailboxAccount(guarded, readerId, legacyId, "read"),
			),
		).rejects.toThrow();
		expect(
			(await db.account.findUniqueOrThrow({ where: { id: oldLoginId } }))
				.providerId,
		).toBe("google");
	});
	test("selected mailbox refresh decrypts only its own credentials and cannot be reused by another user", async () => {
		const network = mockGoogle();
		const account = await db.account.findFirstOrThrow({
			where: {
				userId: actorId,
				providerId: "google-mail",
				accountId: `${namespace}-subject-a`,
			},
		});
		await db.account.update({
			where: { id: account.id },
			data: { accessTokenExpiresAt: new Date(0) },
		});
		expect(
			await roleScope(actorId, () =>
				tokens.accessTokenFor(actorId, "gmail", account.id),
			),
		).toEqual({ outcome: "ok", accessToken: "token-a" });
		expect(
			await roleScope(readerId, () =>
				tokens.accessTokenFor(readerId, "gmail", account.id),
			),
		).toMatchObject({ outcome: "not-connected" });
		expect(network).toHaveBeenCalledTimes(1);
		const stored = await db.account.findUniqueOrThrow({
			where: { id: account.id },
		});
		expect(stored.accessToken).not.toBe("token-a");
		expect(credentials.decrypt(stored.accessToken ?? "")).toBe("token-a");
	});
});
