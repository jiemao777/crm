import { sso } from "@better-auth/sso";
import { db } from "@crm/db";
import { lockAssignmentRoles } from "@crm/db/access-role-lifecycle";
import { type BetterAuthOptions, betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { organization } from "better-auth/plugins/organization";
import {
	AUTH_COOKIE_PREFIX,
	useSecureAuthCookies as shouldUseSecureAuthCookies,
} from "./cookies";
import { env } from "./env";
import { ensureWorkspaceMembership } from "./organization";
import { SYNC_SCOPES } from "./scopes";
import { notifySignedIn } from "./signed-in";
import { revokeOtherSessions } from "./single-session";
import {
	hasSignInAllowList,
	isWorkspaceEmail,
	primaryWorkspaceDomain,
} from "./workspace";

const socialProviders: NonNullable<BetterAuthOptions["socialProviders"]> = {};

if (env.google) {
	socialProviders.google = {
		...env.google,

		scope: [...SYNC_SCOPES],

		accessType: "offline",

		...(primaryWorkspaceDomain() ? { hd: primaryWorkspaceDomain() } : {}),
	};
}

export const auth = betterAuth({
	appName: "CRM",
	baseURL: env.appUrl,

	database: prismaAdapter(db, {
		provider: "postgresql",
	}),

	emailAndPassword: {
		enabled: true,
		autoSignIn: true,
		disableSignUp: true,
	},

	socialProviders,

	account: {
		accountLinking: {
			enabled: true,
			trustedProviders: ["google"],
		},
	},

	session: {
		expiresIn: 60 * 60 * 24 * 7,
		updateAge: 60 * 60 * 24,
		cookieCache: {
			enabled: false,
		},
	},

	rateLimit: {
		enabled: true,
		storage: "database",
	},

	advanced: {
		cookiePrefix: AUTH_COOKIE_PREFIX,

		useSecureCookies: shouldUseSecureAuthCookies(env.appUrl, env.isProduction),
		...(env.cookieDomain && {
			crossSubDomainCookies: {
				enabled: true,
				domain: env.cookieDomain,
			},
		}),
	},

	trustedOrigins: [...env.trustedOrigins],
	hooks: {
		before: createAuthMiddleware(async (ctx) => {
			if (
				[
					"/organization/update-member-role",
					"/organization/remove-member",
					"/organization/invite-member",
					"/organization/accept-invitation",
					"/organization/leave",
					"/organization/update",
					"/organization/cancel-invitation",
				].includes(ctx.path)
			)
				throw new APIError("FORBIDDEN", {
					message: "请通过工作区权限管理入口操作",
				});
		}),
	},

	plugins: [
		organization({
			allowUserToCreateOrganization: false,
			disableOrganizationDeletion: true,
			creatorRole: "owner",

			schema: {
				organization: {
					additionalFields: {
						website: {
							type: "string",
							required: false,
						},
					},
				},
			},
		}),

		sso({
			organizationProvisioning: { disabled: true },
		}),
	],

	databaseHooks: {
		user: {
			create: {
				before: async (user) => {
					if (!hasSignInAllowList()) {
						throw new APIError("FORBIDDEN", {
							message:
								'No one can sign in yet: set ALLOWED_SIGN_IN in .env to your email domain (for example ALLOWED_SIGN_IN="acme.com") and restart.',
						});
					}

					if (!isWorkspaceEmail(user.email)) {
						const domain = primaryWorkspaceDomain();
						throw new APIError("FORBIDDEN", {
							message: domain
								? `This CRM is private. Sign in with your @${domain} account.`
								: "This CRM is private. That address is not on the allow-list.",
						});
					}

					return { data: user };
				},
			},
		},

		session: {
			create: {
				before: async (session) => {
					const user = await db.user.findUnique({
						where: { id: session.userId },
						select: { disabledAt: true },
					});
					if (!user || user.disabledAt)
						throw new APIError("FORBIDDEN", { message: "该账号已停用" });
					const workspaceId = await ensureWorkspaceMembership(session.userId);
					const policy = await db.accessPolicy.findUnique({
						where: { id: "workspace" },
					});
					if (policy && workspaceId) {
						await db.$transaction(async (tx) => {
							await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${workspaceId} FOR UPDATE`;
							const account = await tx.user.findUniqueOrThrow({
								where: { id: session.userId },
								select: { email: true },
							});
							const invitation = await tx.accessInvitation.findUnique({
								where: { email: account.email.toLowerCase() },
							});
							const valid =
								invitation &&
								!invitation.acceptedAt &&
								invitation.expiresAt > new Date();
							const existing = await tx.accessMember.findUnique({
								where: { userId: session.userId },
								select: { userId: true },
							});
							const available = existing
								? []
								: (
										await lockAssignmentRoles(
											tx,
											valid ? invitation.roleIds : ["access-sales"],
										)
									).filter((role) => !role.hidden);
							if (
								!existing &&
								valid &&
								available.length !== new Set(invitation.roleIds).size
							)
								throw new APIError("FORBIDDEN", {
									message: "邀请中的角色已隐藏或删除，请联系管理员更新邀请",
								});
							await tx.accessMember.upsert({
								where: { userId: session.userId },
								create: {
									userId: session.userId,
									roleIds: available.map((role) => role.id),
									teamIds: valid ? invitation.teamIds : [],
								},
								update: {},
							});
							if (valid)
								await tx.accessInvitation.update({
									where: { id: invitation.id },
									data: { acceptedAt: new Date() },
								});
						});
					}

					return {
						data: { ...session, activeOrganizationId: workspaceId ?? null },
					};
				},

				after: async (session) => {
					await revokeOtherSessions(db, session.userId, session.id);
					const user = await db.user.findUnique({
						where: { id: session.userId },
						select: { id: true, email: true },
					});

					if (user) await notifySignedIn(user);
				},
			},
		},
	},
});

export type Auth = typeof auth;
export type Session = typeof auth.$Infer.Session;
export type SessionUser = Session["user"];
