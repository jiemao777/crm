import {
	defaultMailPreferences,
	MAIL_COMPOSE_PREFERENCE_KEYS,
	type MailPreferenceOverride,
	type MailPreferenceStore,
	resolveMailPreferences,
} from "@crm/db/mail-preferences";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
	mailAutoReplyScopeInput,
	saveMailAutoReplyInput,
} from "../../api/src/mail-settings/mail-auto-reply.contracts";
import {
	mailboxAccountScopeInput,
	quickTextInput,
	quickTextListInput,
	removeQuickTextInput,
	resetAccountPreferencesInput,
	savePreferencesInput,
	saveQuickTextInput,
} from "../../api/src/mail-settings/mail-settings.contracts";

const autoReplies = new Map<
	string,
	{ enabled: boolean; subject: string; body: string; version: number | null }
>();
let autoReplyConflict = Bun.argv.includes("--auto-reply-conflict");
if (Bun.argv.includes("--auto-reply-readonly-enabled"))
	autoReplies.set("fixture-member:fixture-gmail", {
		enabled: true,
		subject: "Read-only saved subject",
		body: "Read-only saved body",
		version: 1,
	});

const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing CSS file after --stylesheet.");

type Quick = {
	id: string;
	name: string;
	content: string;
	mailboxAccountId: string | null;
	version: number;
	updatedAt: string;
};
type Failure = "FORBIDDEN" | "INTERNAL_SERVER_ERROR" | undefined;
const baseAccounts = [
	{
		id: "fixture-primary",
		email: "primary@example.test",
		label: "主邮箱",
		provider: "IMAP",
		enabled: true,
		canSend: true,
	},
	{
		id: "fixture-secondary",
		email: "secondary@example.test",
		label: "第二邮箱",
		provider: "IMAP",
		enabled: true,
		canSend: true,
	},
	{
		id: "fixture-gmail",
		email: "readonly@example.test",
		label: "Gmail只读",
		provider: "GMAIL",
		enabled: true,
		canSend: false,
	},
];
const baseTemplates = [
	{
		id: "fixture-template-new",
		name: "报价模板",
		scope: "PERSONAL",
		subject: "Quote",
		version: 0,
	},
	{
		id: "fixture-template-reply",
		name: "团队回复",
		scope: "TEAM",
		subject: "Reply",
		version: 0,
	},
];
function memberData(second: boolean) {
	return {
		store: {
			defaults: resolveMailPreferences(
				defaultMailPreferences(),
				second
					? {
							defaultCc: ["second-member-private@example.test"],
							pasteFormat: "plain",
						}
					: {},
			),
			accounts: {},
		} as MailPreferenceStore,
		version: null as number | null,
		accounts: baseAccounts.map((account) =>
			second
				? {
						...account,
						id: `${account.id}-member-b`,
						email: `second-${account.email}`,
						label: `成员B ${account.label}`,
					}
				: account,
		),
		templates: baseTemplates.map((template) =>
			second
				? {
						...template,
						id: `${template.id}-member-b`,
						name: `成员B ${template.name}`,
					}
				: template,
		),
		texts: new Map<string, Quick>([
			[
				second ? "fixture-quick-b" : "fixture-quick",
				{
					id: second ? "fixture-quick-b" : "fixture-quick",
					name: second ? "成员B私有快速文本" : "报价快捷回复",
					content: second
						? "Second member private text"
						: "收到询价，谢谢！\n<literal text>",
					mailboxAccountId: null,
					version: 0,
					updatedAt: new Date().toISOString(),
				},
			],
		]),
	};
}
const members = new Map([
	["fixture-member", memberData(false)],
	["fixture-member-b", memberData(true)],
]);
let member = "fixture-member";
let writable = true;
let readable = true;
let preferencesError: Failure;
let optionsError: Failure;
let quickError: Failure;
let accessError: Failure;
let mutationError: Failure;
let preferencesDelay = 0;
let preferenceSaves = 0;
let resets = 0;
let quickSaves = 0;
let quickRemoves = 0;
let mutationAttempts = 0;
const controls: string[] = [];
const queryCalls: {
	path: string;
	member: string;
	input?: unknown;
	result: string;
}[] = [];
const mutationCalls: {
	path: string;
	member: string;
	input: unknown;
	result: string;
}[] = [];
function data(userId: string) {
	const value = members.get(userId);
	if (!value)
		throw new TRPCError({
			code: "UNAUTHORIZED",
			message: "No current fixture identity.",
		});
	return value;
}
function failure(code: Failure) {
	if (code)
		throw new TRPCError({
			code,
			message:
				code === "FORBIDDEN"
					? "Current fixture access denied."
					: "Current fixture query failed.",
		});
}
function scope(userId: string, id?: string) {
	const current = data(userId);
	if (id && !current.accounts.some((account) => account.id === id))
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "Mailbox account not found.",
		});
	return current;
}
function preferences(userId: string, mailboxAccountId?: string) {
	const current = scope(userId, mailboxAccountId);
	const override = mailboxAccountId
		? (current.store.accounts[mailboxAccountId] ?? {})
		: {};
	return structuredClone({
		mailboxAccountId: mailboxAccountId ?? null,
		defaults: current.store.defaults,
		override,
		effective: resolveMailPreferences(current.store.defaults, override),
		version: current.version,
		hasOverride: Object.keys(override).length > 0,
	});
}
function cas(userId: string, expected: number | null) {
	const current = data(userId);
	if (current.version !== expected)
		throw new TRPCError({
			code: "CONFLICT",
			message: "Mail settings changed. Reload before saving.",
		});
	current.version = current.version === null ? 0 : current.version + 1;
}
function authorizeWrite(userId: string, path: string, input: unknown) {
	mutationAttempts++;
	const code =
		mutationError ??
		(!writable || !readable || !userId ? "FORBIDDEN" : undefined);
	mutationCalls.push({
		path,
		member: userId,
		input,
		result: code ?? "ATTEMPTED",
	});
	failure(code);
	return data(userId);
}
async function query<T>(
	path: string,
	userId: string,
	input: unknown,
	code: Failure,
	result: () => T,
	delay = 0,
) {
	const rejection =
		code ?? (!readable && path !== "access.me" ? "FORBIDDEN" : undefined);
	const snapshot = rejection ? undefined : result();
	if (delay) await Bun.sleep(delay);
	queryCalls.push({ path, member: userId, input, result: rejection ?? "OK" });
	failure(rejection);
	return snapshot as T;
}
const t = initTRPC.context<{ userId: string }>().create();
const router = t.router({
	mailPush: t.router({ publicKey: t.procedure.query(() => null) }),
	access: t.router({
		me: t.procedure.query(({ ctx }) =>
			query("access.me", ctx.userId, undefined, accessError, () => ({
				userId: ctx.userId,
				systemRole: "member",
				enabled: true,
				policyVersion: 1,
				memberVersion: writable ? 1 : 2,
				teamIds: [],
				roles: [],
				grants: [
					...(readable
						? [{ resource: "mail", action: "read", scope: "own" }]
						: []),
					...(writable
						? [{ resource: "mail", action: "update", scope: "own" }]
						: []),
				],
			})),
		),
	}),
	mailSettings: t.router({
		autoReply: t.procedure
			.input(mailAutoReplyScopeInput)
			.query(({ ctx, input }) =>
				query(
					"mailSettings.autoReply",
					ctx.userId,
					input,
					preferencesError,
					() => {
						scope(ctx.userId, input.mailboxAccountId);
						return structuredClone(
							autoReplies.get(`${ctx.userId}:${input.mailboxAccountId}`) ?? {
								enabled: false,
								subject: "",
								body: "",
								version: null,
							},
						);
					},
				),
			),
		saveAutoReply: t.procedure
			.input(saveMailAutoReplyInput)
			.mutation(({ ctx, input }) => {
				authorizeWrite(ctx.userId, "mailSettings.saveAutoReply", input);
				const member = scope(ctx.userId, input.mailboxAccountId);
				if (
					input.enabled &&
					!member.accounts.find(
						(account) => account.id === input.mailboxAccountId,
					)?.canSend
				)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "Mailbox cannot send.",
					});
				const key = `${ctx.userId}:${input.mailboxAccountId}`;
				const existing = autoReplies.get(key);
				if (autoReplyConflict) {
					autoReplyConflict = false;
					autoReplies.set(key, {
						enabled: false,
						subject: "Remote subject",
						body: "Remote body",
						version: 1,
					});
					throw new TRPCError({
						code: "CONFLICT",
						message: "外出回复设置已变化，请刷新后重试",
					});
				}
				if ((existing?.version ?? null) !== input.expectedVersion)
					throw new TRPCError({
						code: "CONFLICT",
						message: "外出回复设置已变化，请刷新后重试",
					});
				const result = {
					enabled: input.enabled,
					subject: input.subject,
					body: input.body,
					version: (existing?.version ?? 0) + 1,
				};
				autoReplies.set(key, result);
				return result;
			}),
		options: t.procedure.query(({ ctx }) =>
			query("mailSettings.options", ctx.userId, undefined, optionsError, () => {
				const current = data(ctx.userId);
				return { accounts: current.accounts, templates: current.templates };
			}),
		),
		preferences: t.procedure
			.input(mailboxAccountScopeInput)
			.query(({ ctx, input }) =>
				query(
					"mailSettings.preferences",
					ctx.userId,
					input,
					preferencesError,
					() => preferences(ctx.userId, input.mailboxAccountId),
					preferencesDelay,
				),
			),
		savePreferences: t.procedure
			.input(savePreferencesInput)
			.mutation(({ ctx, input }) => {
				const current = authorizeWrite(
					ctx.userId,
					"mailSettings.savePreferences",
					input,
				);
				scope(ctx.userId, input.mailboxAccountId);
				cas(ctx.userId, input.expectedVersion);
				if (input.mailboxAccountId) {
					const prior = current.store.accounts[input.mailboxAccountId] ?? {};
					const preserved: MailPreferenceOverride = {};
					for (const key of MAIL_COMPOSE_PREFERENCE_KEYS)
						if (prior[key] !== undefined)
							Object.assign(preserved, { [key]: prior[key] });
					const next = { ...preserved, ...input.settings };
					for (const key of input.inherit ?? []) delete next[key];
					current.store.accounts[input.mailboxAccountId] = next;
				} else
					current.store.defaults = resolveMailPreferences(
						current.store.defaults,
						input.settings,
					);
				preferenceSaves++;
				return preferences(ctx.userId, input.mailboxAccountId);
			}),
		resetAccountPreferences: t.procedure
			.input(resetAccountPreferencesInput)
			.mutation(({ ctx, input }) => {
				const current = authorizeWrite(
					ctx.userId,
					"mailSettings.resetAccountPreferences",
					input,
				);
				scope(ctx.userId, input.mailboxAccountId);
				cas(ctx.userId, input.expectedVersion);
				delete current.store.accounts[input.mailboxAccountId];
				resets++;
				return preferences(ctx.userId, input.mailboxAccountId);
			}),
		quickTexts: t.procedure.input(quickTextListInput).query(({ ctx, input }) =>
			query("mailSettings.quickTexts", ctx.userId, input, quickError, () => {
				const current = scope(ctx.userId, input.mailboxAccountId);
				return [...current.texts.values()].filter(
					(text) =>
						(!input.globalOnly || text.mailboxAccountId === null) &&
						(!input.mailboxAccountId ||
							!text.mailboxAccountId ||
							text.mailboxAccountId === input.mailboxAccountId) &&
						(!input.q || `${text.name} ${text.content}`.includes(input.q)),
				);
			}),
		),
		quickText: t.procedure.input(quickTextInput).query(({ ctx, input }) => {
			const current = scope(ctx.userId, input.mailboxAccountId);
			const text = current.texts.get(input.id);
			if (
				!text ||
				(input.mailboxAccountId &&
					text.mailboxAccountId &&
					text.mailboxAccountId !== input.mailboxAccountId)
			)
				throw new TRPCError({ code: "NOT_FOUND" });
			return text;
		}),
		saveQuickText: t.procedure
			.input(saveQuickTextInput)
			.mutation(({ ctx, input }) => {
				const store = authorizeWrite(
					ctx.userId,
					"mailSettings.saveQuickText",
					input,
				);
				scope(ctx.userId, input.mailboxAccountId ?? undefined);
				const current = input.id ? store.texts.get(input.id) : null;
				if (input.id && !current) throw new TRPCError({ code: "NOT_FOUND" });
				if ((current?.version ?? null) !== input.expectedVersion)
					throw new TRPCError({ code: "CONFLICT" });
				const row = {
					id: current?.id ?? crypto.randomUUID(),
					name: input.name,
					content: input.content,
					mailboxAccountId: input.mailboxAccountId,
					version: current ? current.version + 1 : 0,
					updatedAt: new Date().toISOString(),
				};
				store.texts.set(row.id, row);
				quickSaves++;
				return row;
			}),
		removeQuickText: t.procedure
			.input(removeQuickTextInput)
			.mutation(({ ctx, input }) => {
				const store = authorizeWrite(
					ctx.userId,
					"mailSettings.removeQuickText",
					input,
				);
				const current = store.texts.get(input.id);
				if (!current) throw new TRPCError({ code: "NOT_FOUND" });
				if (current.version !== input.expectedVersion)
					throw new TRPCError({ code: "CONFLICT" });
				store.texts.delete(input.id);
				quickRemoves++;
				return { removed: true };
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./mail-settings.browser.tsx", import.meta.url).pathname.replace(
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
if (!script) throw new Error("Browser bundle missing");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/" || url.pathname === "/editor") {
			const page = url.pathname === "/editor" ? "editor" : "settings";
			const requested = url.searchParams.get("lang");
			const language =
				requested === "en" || requested === "zh-Hant" ? requested : "zh";
			return new Response(
				`<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Isolated mail settings and editor</title>${stylesheetPath ? '<link rel="stylesheet" href="/styles.css">' : ""}<body><div id="root" data-page="${page}" data-language="${language}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: {
						"content-type": "text/html;charset=utf-8",
						"cache-control": "no-store",
					},
				},
			);
		}
		if (url.pathname === "/styles.css" && stylesheetPath)
			return new Response(Bun.file(stylesheetPath), {
				headers: { "content-type": "text/css;charset=utf-8" },
			});
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/probe") {
			const current = members.get(member);
			return Response.json({
				member,
				writable,
				readable,
				version: current?.version,
				store: current?.store,
				texts: current ? [...current.texts.values()] : [],
				preferenceSaves,
				resets,
				quickSaves,
				quickRemoves,
				mutationAttempts,
				mutationCalls,
				queryCalls,
				controls,
				preferencesDelay,
				database: "none",
				providerSending: false,
				filesWritten: [],
			});
		}
		if (url.pathname === "/remote-change" && request.method === "POST") {
			const current = data(member);
			current.version = current.version === null ? 0 : current.version + 1;
			return Response.json({ version: current.version });
		}
		if (url.pathname === "/control" && request.method === "POST") {
			const input: unknown = await request.json();
			if (
				!input ||
				typeof input !== "object" ||
				!("mode" in input) ||
				typeof input.mode !== "string"
			)
				return new Response("Invalid fixture mode", { status: 400 });
			const mode = input.mode;
			controls.push(mode);
			switch (mode) {
				case "preferences-forbidden":
					preferencesError = "FORBIDDEN";
					break;
				case "options-forbidden":
					optionsError = "FORBIDDEN";
					break;
				case "quick-forbidden":
					quickError = "FORBIDDEN";
					break;
				case "access-forbidden":
					accessError = "FORBIDDEN";
					break;
				case "preferences-error":
					preferencesError = "INTERNAL_SERVER_ERROR";
					break;
				case "options-error":
					optionsError = "INTERNAL_SERVER_ERROR";
					break;
				case "quick-error":
					quickError = "INTERNAL_SERVER_ERROR";
					break;
				case "save-forbidden":
					mutationError = "FORBIDDEN";
					break;
				case "save-error":
					mutationError = "INTERNAL_SERVER_ERROR";
					break;
				case "write-off":
					writable = false;
					break;
				case "read-off":
					readable = false;
					break;
				case "member":
					member =
						member === "fixture-member" ? "fixture-member-b" : "fixture-member";
					break;
				case "empty-identity":
					member = "";
					break;
				case "slow-preferences":
					preferencesDelay = 1200;
					break;
				case "restore":
					member = "fixture-member";
					writable = true;
					readable = true;
					preferencesError = undefined;
					optionsError = undefined;
					quickError = undefined;
					accessError = undefined;
					mutationError = undefined;
					preferencesDelay = 0;
					break;
				default:
					return new Response("Unknown fixture mode", { status: 400 });
			}
			return Response.json({ mode, member, writable, readable });
		}
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({ userId: member }),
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
console.log(
	JSON.stringify({
		url: server.url.toString(),
		database: "none",
		providerSending: false,
		bytes: script.size,
	}),
);
