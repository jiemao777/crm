import { createHash, randomBytes, randomUUID } from "node:crypto";
import { GMAIL_SCOPE } from "@crm/auth";
import type { Db } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import type { EnvironmentVariables } from "../config/env.validation";
import { InjectDatabase } from "../database/database.constants";
import type { TokenResult } from "../google/google-token.service";
import { ZohoCredentialsService } from "../zoho/zoho-credentials.service";

export const GOOGLE_MAIL_PROVIDER_ID = "google-mail";
const SCOPES = ["openid", "email", GMAIL_SCOPE];
const stateSchema = z.object({
	userId: z.string(),
	sessionId: z.string(),
	verifier: z.string(),
	returnUrl: z.string().url(),
	accountId: z.string().nullable(),
	expectedEmail: z.string().nullable(),
});
const tokenSchema = z.object({
	access_token: z.string().min(1),
	refresh_token: z.string().min(1).optional(),
	expires_in: z.number().int().positive().max(86400),
	scope: z.string().optional(),
	token_type: z.string().optional(),
});
const callbackInput = z.object({
	state: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
	code: z.string().min(1).max(4096).optional(),
	error: z.string().min(1).max(200).optional(),
});
const identitySchema = z.object({
	sub: z.string().min(1).max(255),
	email: z
		.string()
		.email()
		.max(320)
		.transform((value) => value.toLowerCase()),
	email_verified: z.literal(true),
});
const stateIdentifier = (state: string) =>
	`google-mail:${createHash("sha256").update(state).digest("hex")}`;
export const parseGoogleMailScopes = (value?: string | null) =>
	value?.split(/[\s,]+/).filter(Boolean) ?? [];

@Injectable()
export class MailGoogleOAuthService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly config: ConfigService<EnvironmentVariables, true>,
		private readonly credentials: ZohoCredentialsService,
	) {}

	status() {
		const clientId = this.config.get("GOOGLE_CLIENT_ID", { infer: true });
		const clientSecret = this.config.get("GOOGLE_CLIENT_SECRET", {
			infer: true,
		});
		const configured =
			!!clientId && !!clientSecret && this.credentials.isConfigured();
		return {
			configured,
			readonly: true,
			callbackUrl: this.callbackUrl(),
			credentialEncryptionConfigured: this.credentials.isConfigured(),
		};
	}

	async start(
		userId: string,
		sessionId: string,
		input: { returnUrl: string; accountId?: string },
	) {
		this.requireConfiguration();
		await new AccessService(this.db).assert(userId, "mail", "update");
		await this.assertSession(userId, sessionId);
		const returnUrl = this.safeReturnUrl(input.returnUrl);
		const account = input.accountId
			? await this.db.mailboxAccount.findFirst({
					where: { id: input.accountId, userId, provider: "GMAIL" },
				})
			: null;
		if (input.accountId && !account)
			throw new ForbiddenException(
				"The selected Gmail mailbox is not owned by you.",
			);
		const state = randomBytes(32).toString("base64url");
		const verifier = randomBytes(48).toString("base64url");
		await this.db.verification.create({
			data: {
				id: randomUUID(),
				identifier: stateIdentifier(state),
				value: this.credentials.encrypt(
					JSON.stringify({
						userId,
						sessionId,
						verifier,
						returnUrl,
						accountId: account?.id ?? null,
						expectedEmail: account?.email ?? null,
					}),
				),
				expiresAt: new Date(Date.now() + 10 * 60_000),
			},
		});
		const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
		url.search = new URLSearchParams({
			client_id: this.requireConfiguration().clientId,
			redirect_uri: this.callbackUrl(),
			response_type: "code",
			scope: SCOPES.join(" "),
			access_type: "offline",
			prompt: "consent select_account",
			include_granted_scopes: "false",
			state,
			code_challenge: createHash("sha256").update(verifier).digest("base64url"),
			code_challenge_method: "S256",
			...(account ? { login_hint: account.email } : {}),
		}).toString();
		return { authorizationUrl: url.href };
	}

	async complete(
		userId: string,
		sessionId: string,
		input: { state?: string; code?: string; error?: string },
	) {
		this.requireConfiguration();
		await this.assertSession(userId, sessionId);
		await new AccessService(this.db).assert(userId, "mail", "update");
		if (!callbackInput.safeParse(input).success)
			throw new BadRequestException(
				"The Gmail authorization state is invalid.",
			);
		const state = await this.db.$transaction(async (tx) => {
			const row = await tx.verification.findFirst({
				where: { identifier: stateIdentifier(input.state ?? "") },
			});
			if (!row)
				throw new BadRequestException(
					"The Gmail authorization has expired or was already used.",
				);
			const data = stateSchema.parse(
				JSON.parse(this.credentials.decrypt(row.value)),
			);
			if (data.userId !== userId || data.sessionId !== sessionId)
				throw new ForbiddenException(
					"Use the same CRM session that started Gmail authorization.",
				);
			if (row.expiresAt.getTime() <= Date.now())
				throw new BadRequestException("The Gmail authorization has expired.");
			const consumed = await tx.verification.deleteMany({
				where: { id: row.id, expiresAt: { gt: new Date() } },
			});
			if (!consumed.count)
				throw new BadRequestException(
					"The Gmail authorization was already used.",
				);
			return data;
		});
		const redirect = (result: "connected" | "canceled" | "failed") => {
			const url = new URL(this.safeReturnUrl(state.returnUrl));
			url.searchParams.set("mailGoogle", result);
			return url.href;
		};
		if (input.error) return { redirectUrl: redirect("canceled") };
		if (!input.code || input.code.length > 4096)
			return { redirectUrl: redirect("failed") };
		try {
			const config = this.requireConfiguration();
			const token = await this.tokenRequest(
				new URLSearchParams({
					client_id: config.clientId,
					client_secret: config.clientSecret,
					redirect_uri: this.callbackUrl(),
					code: input.code,
					code_verifier: state.verifier,
					grant_type: "authorization_code",
				}),
			);
			if (!parseGoogleMailScopes(token.scope).includes(GMAIL_SCOPE))
				throw new ForbiddenException("Gmail read access was not granted.");
			const identityResponse = await fetch(
				"https://openidconnect.googleapis.com/v1/userinfo",
				{
					headers: { authorization: `Bearer ${token.access_token}` },
					signal: AbortSignal.timeout(10_000),
				},
			);
			if (!identityResponse.ok)
				throw new ForbiddenException(
					"Google mailbox identity could not be verified.",
				);
			const identity = identitySchema.parse(await identityResponse.json());
			if (state.expectedEmail && identity.email !== state.expectedEmail)
				throw new ForbiddenException("Reconnect the same Gmail email address.");
			await this.storeConnection(
				userId,
				sessionId,
				state.accountId,
				identity,
				token,
			);
			return { redirectUrl: redirect("connected") };
		} catch {
			return { redirectUrl: redirect("failed") };
		}
	}

	async accessTokenFor(
		userId: string,
		oauthAccountId: string,
	): Promise<TokenResult> {
		if (!this.status().configured)
			return {
				outcome: "not-connected",
				reason: "Gmail mailbox authorization is not configured.",
			};
		const account = await this.db.account.findFirst({
			where: {
				id: oauthAccountId,
				userId,
				providerId: GOOGLE_MAIL_PROVIDER_ID,
			},
		});
		if (!account || !parseGoogleMailScopes(account.scope).includes(GMAIL_SCOPE))
			return {
				outcome: "not-connected",
				reason: "The selected Gmail mailbox is not authorized.",
			};
		try {
			if (
				account.accessToken &&
				account.accessTokenExpiresAt &&
				account.accessTokenExpiresAt.getTime() > Date.now() + 60_000
			)
				return {
					outcome: "ok",
					accessToken: this.credentials.decrypt(account.accessToken),
				};
			if (!account.refreshToken)
				return {
					outcome: "needs-reconnect",
					reason: "Reconnect this Gmail mailbox to renew read access.",
				};
			const config = this.requireConfiguration();
			const token = await this.tokenRequest(
				new URLSearchParams({
					client_id: config.clientId,
					client_secret: config.clientSecret,
					refresh_token: this.credentials.decrypt(account.refreshToken),
					grant_type: "refresh_token",
				}),
			);
			if (
				token.scope &&
				!parseGoogleMailScopes(token.scope).includes(GMAIL_SCOPE)
			)
				throw new ForbiddenException("Gmail read access was removed.");
			const changed = await this.db.account.updateMany({
				where: {
					id: account.id,
					userId,
					providerId: GOOGLE_MAIL_PROVIDER_ID,
					updatedAt: account.updatedAt,
				},
				data: {
					accessToken: this.credentials.encrypt(token.access_token),
					accessTokenExpiresAt: new Date(Date.now() + token.expires_in * 1000),
					...(token.refresh_token
						? { refreshToken: this.credentials.encrypt(token.refresh_token) }
						: {}),
				},
			});
			if (!changed.count)
				return {
					outcome: "needs-reconnect",
					reason: "The Gmail connection changed while access was renewed.",
				};
			return { outcome: "ok", accessToken: token.access_token };
		} catch {
			return {
				outcome: "needs-reconnect",
				reason: "Google could not renew this mailbox's read access.",
			};
		}
	}

	private async storeConnection(
		userId: string,
		sessionId: string,
		requestedAccountId: string | null,
		identity: z.infer<typeof identitySchema>,
		token: z.infer<typeof tokenSchema>,
	) {
		await this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR UPDATE`;
			await new AccessService(tx as Db).assert(userId, "mail", "update");
			if (
				!(await tx.session.count({
					where: { id: sessionId, userId, expiresAt: { gt: new Date() } },
				}))
			)
				throw new UnauthorizedException(
					"The CRM session expired during Gmail authorization.",
				);
			const mailbox = await tx.mailboxAccount.findUnique({
				where: {
					userId_provider_email: {
						userId,
						provider: "GMAIL",
						email: identity.email,
					},
				},
			});
			if (requestedAccountId && mailbox?.id !== requestedAccountId)
				throw new ConflictException("The Gmail mailbox identity changed.");
			const existing = await tx.account.findFirst({
				where: {
					userId,
					providerId: GOOGLE_MAIL_PROVIDER_ID,
					accountId: identity.sub,
				},
			});
			if (!token.refresh_token && !existing?.refreshToken)
				throw new BadRequestException(
					"Google did not grant offline mailbox access. Authorize this mailbox again.",
				);
			const data = {
				accessToken: this.credentials.encrypt(token.access_token),
				accessTokenExpiresAt: new Date(Date.now() + token.expires_in * 1000),
				refreshToken: token.refresh_token
					? this.credentials.encrypt(token.refresh_token)
					: existing?.refreshToken,
				scope: SCOPES.join(" "),
			};
			const oauth = existing
				? await tx.account.update({ where: { id: existing.id }, data })
				: await tx.account.create({
						data: {
							id: randomUUID(),
							userId,
							providerId: GOOGLE_MAIL_PROVIDER_ID,
							accountId: identity.sub,
							...data,
						},
					});
			const account = mailbox
				? await tx.mailboxAccount.update({
						where: { id: mailbox.id },
						data: {
							oauthAccountId: oauth.id,
							enabled: true,
							status: "IDLE",
							lastError: null,
							retryAfter: null,
							version: { increment: 1 },
						},
					})
				: await tx.mailboxAccount.create({
						data: {
							userId,
							provider: "GMAIL",
							email: identity.email,
							oauthAccountId: oauth.id,
							legacyDefault: false,
						},
					});
			const sync = await tx.mailboxSync.findFirst({
				where: { userId, mailboxAccountId: account.id },
			});
			if (!sync)
				await tx.mailboxSync.create({
					data: {
						userId,
						source: `gmail:${account.id}`,
						mailboxAccountId: account.id,
						autoCreate: false,
					},
				});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "mailbox.google.connect",
					targetId: account.id,
					after: { provider: "GMAIL", email: identity.email, readonly: true },
				},
			});
		});
	}

	private async assertSession(userId: string, sessionId: string) {
		if (
			!sessionId ||
			!(await this.db.session.count({
				where: { id: sessionId, userId, expiresAt: { gt: new Date() } },
			}))
		)
			throw new UnauthorizedException(
				"The CRM session has expired. Sign in again before connecting Gmail.",
			);
	}

	private safeReturnUrl(value: string) {
		let url: URL;
		try {
			url = new URL(value);
		} catch {
			throw new BadRequestException("Invalid Gmail return URL.");
		}
		const allowed = (
			this.config.get("APP_URL", { infer: true }) ?? "http://localhost:3000"
		)
			.split(",")
			.map((origin) => new URL(origin.trim()).origin);
		if (
			!allowed.includes(url.origin) ||
			url.username ||
			url.password ||
			!/^\/[^/]+\/settings\/mail-accounts\/?$/.test(url.pathname)
		)
			throw new BadRequestException(
				"Return to the mailbox settings page after Gmail authorization.",
			);
		url.search = "";
		url.hash = "";
		return url.href;
	}

	private callbackUrl() {
		return new URL(
			"/api/mail-accounts/google/callback",
			this.config.get("API_URL", { infer: true }) ??
				process.env.BETTER_AUTH_URL ??
				"http://localhost:3001",
		).href;
	}

	private requireConfiguration() {
		const clientId = this.config.get("GOOGLE_CLIENT_ID", { infer: true });
		const clientSecret = this.config.get("GOOGLE_CLIENT_SECRET", {
			infer: true,
		});
		if (!clientId || !clientSecret || !this.credentials.isConfigured())
			throw new ServiceUnavailableException(
				"Google mailbox authorization is not configured.",
			);
		return { clientId, clientSecret };
	}

	private async tokenRequest(body: URLSearchParams) {
		const response = await fetch("https://oauth2.googleapis.com/token", {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body,
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok)
			throw new ForbiddenException(
				"Google mailbox authorization could not be renewed.",
			);
		return tokenSchema.parse(await response.json());
	}
}
