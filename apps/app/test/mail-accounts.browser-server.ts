import { RESOURCE_ACTIONS } from "@crm/db/access-policy";
import { defaultMailPreferences } from "@crm/db/mail-preferences";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
	type ProviderMailboxSyncOutcome,
	presentMailboxSyncResult,
} from "../../api/src/mail-accounts/mail-account-sync-result";
import {
	connectMailboxAccountInput,
	mailboxAccountIdInput,
	mailboxAliasIdInput,
	saveMailboxAccountGrantInput,
	saveMailboxAliasInput,
	startGoogleMailboxInput,
	updateMailboxAccountInput,
	verifyMailboxAliasInput,
} from "../../api/src/mail-accounts/mail-accounts.contracts";
import {
	mailboxAccountScopeInput,
	savePreferencesInput,
} from "../../api/src/mail-settings/mail-settings.contracts";

type Alias = {
	id: string;
	email: string;
	displayName: string;
	verified: boolean;
	verifiedAt: string | null;
	version: number;
};
type Account = {
	id: string;
	ownerId: string;
	provider: string;
	email: string;
	label: string;
	enabled: boolean;
	version: number;
	owned: boolean;
	legacyDefault: boolean;
	imapHost: string | null;
	imapPort: number | null;
	imapSecure: boolean | null;
	smtpHost: string | null;
	smtpPort: number | null;
	smtpSecure: boolean | null;
	status: string;
	lastSyncedAt: string | null;
	lastError: string | null;
	retryAfter: string | null;
	autoCreate: boolean;
	canRead: boolean;
	canSend: boolean;
	canDownload: boolean;
	aliases: Alias[];
};
type Grant = {
	recipientId: string;
	canRead: boolean;
	canSend: boolean;
	canDownload: boolean;
	version: number;
};
const ownerId = "fixture-owner";
const syncModes = [
	"synced",
	"skipped",
	"running",
	"reconnect",
	"rate-limited",
	"failed",
	"continuation",
	"legacy",
] as const;
type SyncMode = (typeof syncModes)[number];
let syncMode: SyncMode = "synced";

const stylesheetArgument = process.argv.indexOf("--stylesheet");
const stylesheet =
	stylesheetArgument >= 0 ? process.argv[stylesheetArgument + 1] : undefined;
const recipients = [
	{ id: "fixture-alex", name: "Alex", email: "alex@example.test" },
	{ id: "fixture-mei", name: "Mei", email: "mei@example.test" },
];
const accounts: Account[] = [
	{
		id: "fixture-primary",
		ownerId,
		provider: "ZOHO",
		email: "primary@example.test",
		label: "主邮箱",
		enabled: true,
		version: 0,
		owned: true,
		legacyDefault: true,
		imapHost: "imap.zoho.com",
		imapPort: 993,
		imapSecure: true,
		smtpHost: "smtp.zoho.com",
		smtpPort: 465,
		smtpSecure: true,
		status: "IDLE",
		lastSyncedAt: "2026-10-08T00:00:00.000Z",
		lastError: null,
		retryAfter: null,
		autoCreate: false,
		canRead: true,
		canSend: true,
		canDownload: true,
		aliases: [
			{
				id: "fixture-alias",
				email: "sales@example.test",
				displayName: "Export team",
				verified: false,
				verifiedAt: null,
				version: 0,
			},
		],
	},
	{
		id: "fixture-secondary",
		ownerId,
		provider: "IMAP",
		email: "secondary@example.test",
		label: "第二邮箱",
		enabled: true,
		version: 0,
		owned: true,
		legacyDefault: false,
		imapHost: "imap.example.test",
		imapPort: 993,
		imapSecure: true,
		smtpHost: "smtp.example.test",
		smtpPort: 587,
		smtpSecure: false,
		status: "IDLE",
		lastSyncedAt: null,
		lastError: null,
		retryAfter: null,
		autoCreate: false,
		canRead: true,
		canSend: true,
		canDownload: true,
		aliases: [],
	},
	{
		id: "fixture-gmail",
		ownerId,
		provider: "GMAIL",
		email: "readonly@gmail.example.test",
		label: "Gmail只读",
		enabled: true,
		version: 0,
		owned: true,
		legacyDefault: false,
		imapHost: null,
		imapPort: null,
		imapSecure: null,
		smtpHost: null,
		smtpPort: null,
		smtpSecure: null,
		status: "IDLE",
		lastSyncedAt: null,
		lastError: null,
		retryAfter: null,
		autoCreate: false,
		canRead: true,
		canSend: false,
		canDownload: true,
		aliases: [],
	},
	{
		id: "fixture-delegated",
		ownerId: "fixture-other",
		provider: "IMAP",
		email: "delegated@example.test",
		label: "获授权邮箱",
		enabled: true,
		version: 0,
		owned: false,
		legacyDefault: false,
		imapHost: null,
		imapPort: null,
		imapSecure: null,
		smtpHost: null,
		smtpPort: null,
		smtpSecure: null,
		status: "IDLE",
		lastSyncedAt: null,
		lastError: null,
		retryAfter: null,
		autoCreate: false,
		canRead: true,
		canSend: false,
		canDownload: false,
		aliases: [],
	},
];
const grants = new Map<string, Grant[]>([
	[
		"fixture-primary",
		[
			{
				recipientId: "fixture-alex",
				canRead: true,
				canSend: false,
				canDownload: false,
				version: 1,
			},
		],
	],
]);
let preferenceVersion: number | null = 0;
const preferences = {
	...defaultMailPreferences(),
	defaultSenderMailboxAccountId: "fixture-primary" as string | null,
};
const calls: {
	operation: string;
	accountId?: string;
	recipientId?: string;
	email?: string;
}[] = [];
const codes = new Map<string, string>();
let restricted = false;
function findAccount(id: string, owned = false) {
	const account = accounts.find(
		(item) => item.id === id && (!owned || item.owned),
	);
	if (!account)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "Mailbox account not found.",
		});
	return account;
}
function mutation() {
	if (restricted)
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Read-only fixture role.",
		});
}
function presentation() {
	return { configured: true, items: accounts };
}
function version(account: Account, expected: number | undefined) {
	if (expected !== account.version)
		throw new TRPCError({
			code: "CONFLICT",
			message: "Mailbox settings changed. Reload before saving.",
		});
}
const t = initTRPC.create();
const router = t.router({
	access: t.router({
		me: t.procedure.query(() => ({
			userId: ownerId,
			enabled: true,
			grants: RESOURCE_ACTIONS.mail
				.filter((action) => !restricted || action === "read")
				.map((action) => ({ resource: "mail", action, scope: "own" })),
			policyVersion: 0,
			memberVersion: 0,
			systemRole: "member",
			teamIds: [],
			roles: [],
		})),
	}),
	google: t.router({
		status: t.procedure.query(() => ({ configured: false, sources: [] })),
		zohoStatus: t.procedure.query(() => ({
			configured: true,
			connected: true,
		})),
	}),
	mailSettings: t.router({
		preferences: t.procedure.input(mailboxAccountScopeInput).query(() => ({
			version: preferenceVersion,
			defaults: preferences,
			override: {},
			effective: preferences,
			hasOverride: false,
		})),
		savePreferences: t.procedure
			.input(savePreferencesInput)
			.mutation(({ input }) => {
				mutation();
				if (input.expectedVersion !== preferenceVersion)
					throw new TRPCError({ code: "CONFLICT" });
				const id = input.settings.defaultSenderMailboxAccountId;
				if (id && !findAccount(id, true).canSend)
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "This account cannot send mail.",
					});
				Object.assign(preferences, input.settings);
				preferenceVersion = (preferenceVersion ?? -1) + 1;
				calls.push({ operation: "default", accountId: id ?? undefined });
				return { version: preferenceVersion };
			}),
	}),
	mailAccounts: t.router({
		googleStatus: t.procedure.query(() => ({
			configured: false,
			readonly: true,
			callbackUrl: "http://localhost:3001/api/mail-accounts/google/callback",
			credentialEncryptionConfigured: true,
		})),
		startGoogle: t.procedure.input(startGoogleMailboxInput).mutation(() => {
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message: "Google is unavailable in this synthetic fixture.",
			});
		}),
		list: t.procedure.query(presentation),
		connect: t.procedure
			.input(connectMailboxAccountInput)
			.mutation(({ input }) => {
				mutation();
				const existing = input.accountId
					? findAccount(input.accountId, true)
					: null;
				if (existing) version(existing, input.version);
				const account: Account = {
					id: existing?.id ?? crypto.randomUUID(),
					ownerId,
					provider: input.provider,
					email: input.email,
					label: input.label,
					enabled: true,
					version: existing ? existing.version + 1 : 0,
					owned: true,
					legacyDefault: false,
					imapHost: input.imapHost,
					imapPort: input.imapPort,
					imapSecure: input.imapSecure,
					smtpHost: input.smtpHost,
					smtpPort: input.smtpPort,
					smtpSecure: input.smtpSecure,
					status: "IDLE",
					lastSyncedAt: null,
					lastError: null,
					retryAfter: null,
					autoCreate: false,
					canRead: true,
					canSend: true,
					canDownload: true,
					aliases: existing?.aliases ?? [],
				};
				if (existing) Object.assign(existing, account);
				else accounts.push(account);
				calls.push({
					operation: "connect-substitute",
					accountId: account.id,
					email: account.email,
				});
				return presentation();
			}),
		update: t.procedure
			.input(updateMailboxAccountInput)
			.mutation(({ input }) => {
				mutation();
				const account = findAccount(input.accountId, true);
				version(account, input.version);
				if (input.enabled !== undefined) {
					account.enabled = input.enabled;
					account.canSend =
						input.enabled &&
						account.provider !== "GMAIL" &&
						account.smtpHost !== null;
				}
				if (input.label !== undefined) account.label = input.label;
				account.version++;
				calls.push({ operation: "update", accountId: account.id });
				return presentation();
			}),
		disconnect: t.procedure
			.input(mailboxAccountIdInput)
			.mutation(({ input }) => {
				mutation();
				const account = findAccount(input.accountId, true);
				account.enabled = false;
				account.canSend = false;
				account.version++;
				calls.push({ operation: "disconnect", accountId: account.id });
				return presentation();
			}),
		syncNow: t.procedure.input(mailboxAccountIdInput).mutation(({ input }) => {
			mutation();
			const account = findAccount(input.accountId, true);
			const status =
				syncMode === "running"
					? "skipped"
					: syncMode === "continuation" || syncMode === "legacy"
						? "synced"
						: syncMode;
			const outcome: ProviderMailboxSyncOutcome = {
				status,
				...(status === "synced" ? { messagesWritten: 0 } : {}),
				reason:
					syncMode === "running"
						? "A mailbox sync is already running."
						: status === "skipped"
							? "This mailbox account is not connected."
							: status === "rate-limited"
								? "429 provider quota"
								: status === "reconnect"
									? "Mailbox authorization expired."
									: status === "failed"
										? "Socket timeout synthetic-private-detail"
										: undefined,
			};
			if (status === "synced") account.lastSyncedAt = new Date().toISOString();
			account.status =
				syncMode === "running" || syncMode === "continuation"
					? "RUNNING"
					: status === "reconnect"
						? "NEEDS_RECONNECT"
						: status === "failed"
							? "FAILED"
							: "IDLE";
			calls.push({ operation: "sync-substitute", accountId: account.id });
			return syncMode === "legacy"
				? presentation()
				: {
						...presentation(),
						sync: presentMailboxSyncResult(
							account.id,
							outcome,
							syncMode === "continuation" && account.provider === "GMAIL",
						),
					};
		}),
		reconcileGoogle: t.procedure.mutation(() => {
			mutation();
			calls.push({ operation: "google-reconcile-substitute" });
		}),
		recipients: t.procedure.input(mailboxAccountIdInput).query(({ input }) => {
			findAccount(input.accountId, true);
			return recipients;
		}),
		grants: t.procedure.input(mailboxAccountIdInput).query(({ input }) => {
			findAccount(input.accountId, true);
			return grants.get(input.accountId) ?? [];
		}),
		saveGrant: t.procedure
			.input(saveMailboxAccountGrantInput)
			.mutation(({ input }) => {
				mutation();
				const account = findAccount(input.accountId, true);
				if (
					(account.provider === "GMAIL" && input.canSend) ||
					(input.canDownload && !input.canRead)
				)
					throw new TRPCError({ code: "BAD_REQUEST" });
				const rows = grants.get(input.accountId) ?? [];
				const current = rows.find(
					(item) => item.recipientId === input.recipientId,
				);
				if ((current?.version ?? 0) !== input.version)
					throw new TRPCError({ code: "CONFLICT" });
				const row = {
					recipientId: input.recipientId,
					canRead: input.canRead,
					canSend: input.canSend,
					canDownload: input.canDownload,
					version: (current?.version ?? 0) + 1,
				};
				if (current) Object.assign(current, row);
				else rows.push(row);
				grants.set(input.accountId, rows);
				calls.push({
					operation: "grant",
					accountId: input.accountId,
					recipientId: input.recipientId,
				});
				return row;
			}),
		addAlias: t.procedure.input(saveMailboxAliasInput).mutation(({ input }) => {
			mutation();
			const account = findAccount(input.accountId, true);
			if (!account.canSend) throw new TRPCError({ code: "BAD_REQUEST" });
			account.aliases.push({
				id: crypto.randomUUID(),
				email: input.email,
				displayName: input.displayName,
				verifiedAt: null,
				verified: false,
				version: 0,
			});
			calls.push({
				operation: "add-alias",
				accountId: input.accountId,
				email: input.email,
			});
		}),
		requestAliasVerification: t.procedure
			.input(mailboxAliasIdInput)
			.mutation(({ input }) => {
				mutation();
				findAccount(input.accountId, true);
				codes.set(input.aliasId, "123456");
				calls.push({
					operation: "verification-substitute",
					accountId: input.accountId,
				});
				return { sent: true };
			}),
		verifyAlias: t.procedure
			.input(verifyMailboxAliasInput)
			.mutation(({ input }) => {
				mutation();
				const alias = findAccount(input.accountId, true).aliases.find(
					(item) => item.id === input.aliasId,
				);
				if (!alias || codes.get(input.aliasId) !== input.code)
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "Incorrect verification code.",
					});
				alias.verified = true;
				alias.verifiedAt = new Date().toISOString();
				alias.version++;
				calls.push({ operation: "verify-alias", accountId: input.accountId });
				return presentation();
			}),
		removeAlias: t.procedure
			.input(mailboxAliasIdInput)
			.mutation(({ input }) => {
				mutation();
				const account = findAccount(input.accountId, true);
				account.aliases = account.aliases.filter(
					(item) => item.id !== input.aliasId,
				);
				calls.push({ operation: "remove-alias", accountId: input.accountId });
				return presentation();
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./mail-accounts.browser.tsx", import.meta.url).pathname.replace(
			/^\/([A-Z]:)/,
			"$1",
		),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const script = build.outputs.find((output) => output.path.endsWith(".js"));
if (!script) throw new Error("Mailbox fixture bundle missing.");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/") {
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			return new Response(
				`<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Isolated mailbox accounts fixture</title>${stylesheet ? '<link rel="stylesheet" href="/styles.css">' : ""}<body><div id="root" data-language="${language}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: {
						"content-type": "text/html;charset=utf-8",
						"cache-control": "no-store",
					},
				},
			);
		}
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css" && stylesheet)
			return new Response(Bun.file(stylesheet), {
				headers: { "content-type": "text/css" },
			});
		if (url.pathname === "/probe")
			return Response.json({
				syncMode,
				accounts,
				grants: Object.fromEntries(grants),
				preferences,
				calls,
				codes: Object.fromEntries(codes),
				database: "none",
				providerSending: false,
				restricted,
			});
		if (url.pathname === "/read-only" && request.method === "POST") {
			restricted = true;
			return Response.json({ restricted });
		}
		if (
			url.pathname.startsWith("/sync-outcome/") &&
			request.method === "POST"
		) {
			const mode = url.pathname.slice("/sync-outcome/".length);
			const selected = syncModes.find((item) => item === mode);
			if (!selected)
				return Response.json(
					{ error: "Unknown sync fixture outcome." },
					{ status: 400 },
				);
			syncMode = selected;
			return Response.json({
				syncMode,
				database: "none",
				providerSending: false,
			});
		}
		if (url.pathname === "/api/auth/link-social")
			return Response.json(
				{ error: "OAuth disabled in this isolated fixture" },
				{ status: 403 },
			);
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 200);
			return Response.json({ cleaned: true });
		}
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false })}\n`,
);
