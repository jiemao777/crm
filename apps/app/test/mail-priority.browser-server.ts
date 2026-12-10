import { createHash } from "node:crypto";
import {
	plainMailDocument,
	readMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import {
	defaultMailPreferences,
	MAIL_PASTE_FORMATS,
	type MailPreferences,
} from "@crm/db/mail-preferences";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";
import {
	deleteDraftInput,
	draftInput,
	recipientSuggestionInput,
	type SaveDraftInput,
	saveDraftInput,
} from "../../api/src/google/google.contracts";
import { selectMailboxSenderInput } from "../../api/src/mail-accounts/mail-accounts.contracts";
import { mailboxAccountScopeInput } from "../../api/src/mail-settings/mail-settings.contracts";
import type { RouterOutputs } from "../lib/trpc/types";

type Draft = RouterOutputs["google"]["draft"];
type Session = {
	preferences: MailPreferences;
	aiAvailable: boolean;
	queryInputs: { path: string; input: unknown }[];
	id: string;
	pasteFormat: MailPreferences["pasteFormat"];
	drafts: Map<string, Draft>;
	saves: number;
	conflicts: number;
	blockedSend: number;
	blockedSchedule: number;
	blockedUpload: number;
	blockedOther: number;
	queries: Record<string, number>;
	mutations: { path: string; result: string }[];
};
const actorId = "compose-defaults-actor";
const accountId = "compose-defaults-own-account";
const email = "owner@example.test";
const token = crypto.randomUUID();
const sessions = new Map<string, Session>();
const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing stylesheet file after --stylesheet.");

function fingerprint(draft: Omit<Draft, "contentVersion">) {
	return createHash("sha256")
		.update(
			JSON.stringify([
				draft.threadId,
				draft.inReplyTo,
				draft.references,
				draft.to,
				draft.cc,
				draft.bcc,
				draft.subject,
				draft.body,
				draft.editorDocument,
				draft.composeMode,
				draft.originMessageId,
				draft.senderOwnerId,
				draft.senderAccountId,
				draft.senderAliasId,
				draft.trackingRequested,
			]),
		)
		.digest("hex");
}

function initialDraft(kind: "new" | "old"): Draft {
	const body =
		kind === "new"
			? "Please find attached the quotation attachment"
			: "Saved old draft body";
	const base: Omit<Draft, "contentVersion"> = {
		id: `compose-defaults-${kind}`,
		senderOwnerId: null,
		senderAccountId: accountId,
		senderAliasId: null,
		trackingRequested: kind === "new",
		readReceiptRequested: false,
		urgent: false,
		markPending: false,
		privateNote: null,
		threadId: null,
		inReplyTo: null,
		references: null,
		to: [{ email: "recipient@example.test", name: null }],
		cc: kind === "new" ? [{ email: "cc@example.test", name: null }] : [],
		bcc: kind === "new" ? [{ email: "bcc@example.test", name: null }] : [],
		subject:
			kind === "new" ? "Defaults saved on creation" : "Existing legacy draft",
		body,
		editorDocument: plainMailDocument(body),
		bodyHtml: renderMailDocument(plainMailDocument(body)).html,
		composeMode: "NEW",
		originMessageId: null,
		status: "DRAFT",
		submissionOutcome: null,
		lastError: null,
		sentMessageId: null,
		sentFrom: null,
		sentAt: null,
		createdAt: "2026-10-08T00:00:00.000Z",
		updatedAt: "2026-10-08T00:00:00.000Z",
		attachments: [],
	};
	return { ...base, contentVersion: fingerprint(base) };
}

function newSession(pasteFormat: MailPreferences["pasteFormat"]): Session {
	const session: Session = {
		id: crypto.randomUUID(),
		pasteFormat,
		preferences: defaultMailPreferences(),
		aiAvailable: true,
		queryInputs: [],
		drafts: new Map(
			["new", "old"].map((kind) => {
				const draft = initialDraft(kind === "new" ? "new" : "old");
				return [draft.id, draft];
			}),
		),
		saves: 0,
		conflicts: 0,
		blockedSend: 0,
		blockedSchedule: 0,
		blockedUpload: 0,
		blockedOther: 0,
		queries: {},
		mutations: [],
	};
	sessions.set(session.id, session);
	return session;
}

function requireDraft(session: Session, id: string): Draft {
	const draft = session.drafts.get(id);
	if (!draft) throw new TRPCError({ code: "NOT_FOUND" });
	return draft;
}

function compareDraft(session: Session, draft: Draft, expected?: string) {
	if (expected !== draft.contentVersion) {
		session.conflicts++;
		throw new TRPCError({ code: "CONFLICT", message: "Memory draft changed." });
	}
}

function save(session: Session, input: SaveDraftInput): Draft {
	const previous = requireDraft(session, input.draftId ?? "");
	compareDraft(session, previous, input.expectedContentVersion);
	let document: ReturnType<typeof readMailDocument>;
	try {
		document = readMailDocument(
			input.editorDocument ?? plainMailDocument(input.body),
		);
	} catch {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "Invalid mail document.",
		});
	}
	const rendered = renderMailDocument(document);
	const next = {
		...previous,
		threadId: input.threadId ?? null,
		inReplyTo: input.inReplyTo ?? null,
		references: input.references ?? null,
		to: input.to.map((item) => ({ ...item, name: item.name ?? null })),
		cc: input.cc.map((item) => ({ ...item, name: item.name ?? null })),
		bcc: input.bcc.map((item) => ({ ...item, name: item.name ?? null })),
		subject: input.subject,
		body: rendered.text,
		bodyHtml: rendered.html,
		editorDocument: document,
		composeMode: input.composeMode ?? previous.composeMode,
		originMessageId: input.originMessageId ?? null,
		trackingRequested: input.trackingRequested ?? previous.trackingRequested,
		updatedAt: new Date().toISOString(),
	};
	const draft = { ...next, contentVersion: fingerprint(next) };
	session.drafts.set(draft.id, draft);
	session.saves++;
	return draft;
}

const t = initTRPC.context<{ session: Session }>().create();
const procedure = t.procedure.use(
	async ({ ctx, path, type, next, getRawInput }) => {
		if (type === "query") {
			ctx.session.queries[path] = (ctx.session.queries[path] ?? 0) + 1;
			ctx.session.queryInputs.push({ path, input: await getRawInput() });
		}
		const result = await next();
		if (type === "mutation") {
			ctx.session.mutations.push({
				path,
				result: result.ok ? "OK" : result.error.code,
			});
			ctx.session.mutations = ctx.session.mutations.slice(-60);
		}
		return result;
	},
);
const blocked = (
	kind: "blockedSend" | "blockedSchedule" | "blockedUpload" | "blockedOther",
) =>
	procedure.input(z.unknown()).mutation(({ ctx }) => {
		ctx.session[kind]++;
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "This memory fixture blocks this action.",
		});
	});
const router = t.router({
	workspace: t.router({
		get: procedure.query(() => ({ slug: "qa", name: "Synthetic UI" })),
	}),
	companies: t.router({
		options: procedure.input(z.unknown()).query(() => []),
	}),
	contacts: t.router({
		list: procedure.input(z.unknown()).query(() => ({ rows: [], total: 0 })),
	}),
	mailOrganization: t.router({
		list: procedure.query(() => ({
			labels: [],
			folders: [],
			rules: [],
			blacklist: [],
			accounts: [],
		})),
	}),
	mailWork: t.router({
		list: procedure
			.input(z.unknown())
			.query(() => ({ items: [], nextCursor: null })),
		counts: procedure.query(() => ({ reply: 0, pending: 0 })),
	}),

	google: t.router({
		mailCollisions: procedure.input(z.unknown()).query(() => ({
			mode: "FULL",
			scope: "COMPANY",
			matches: [
				{
					companyId: "synthetic-customer",
					companyName: "合成客户 Synthetic customer",
					followers: [
						{ id: "colleague", name: "合成同事 Synthetic colleague" },
					],
				},
			],
		})),
		startCompose: procedure.input(z.unknown()).mutation(({ ctx }) => ({
			draft: requireDraft(ctx.session, "compose-defaults-new"),
			notices: [],
			preferences: ctx.session.preferences,
		})),
		threads: procedure.input(z.unknown()).query(() => ({
			threads: [
				{
					id: "synthetic-thread",
					subject: "Synthetic quotation",
					messageCount: 1,
					attachmentCount: 0,
					canManage: true,
					subordinateId: null,
					correspondence: "CUSTOMER",
					unread: true,
					starred: false,
					linked: false,
					firstMessageAt: "2026-10-10T00:00:00Z",
					lastMessageAt: "2026-10-10T00:00:00Z",
					company: null,
					contact: null,
					latest: {
						id: "synthetic-message",
						direction: "INBOUND",
						fromEmail: "buyer@example.test",
						fromName: "Synthetic buyer",
						recipients: [],
						snippet: "Synthetic received quotation",
						isRead: false,
						isStarred: false,
						deliveryOutcome: null,
					},
				},
			],
			nextCursor: null,
		})),
		markThreadRead: procedure
			.input(z.unknown())
			.mutation(() => ({ updated: true })),
		thread: procedure
			.input(z.object({ threadId: z.literal("synthetic-thread") }))
			.query(() => ({
				id: "synthetic-thread",
				subject: "Synthetic quotation",
				lastMessageAt: "2026-10-10T00:00:00Z",
				contact: null,
				company: null,
				conversationMessages: 1,
				canManage: false,
				canReply: false,
				canDownload: false,
				messages: [
					{
						id: "synthetic-message",
						subject: "Synthetic quotation",
						sentAt: "2026-10-10T00:00:00Z",
						fromEmail: "buyer@example.test",
						fromName: "Synthetic buyer",
						direction: "INBOUND",
						body: "The full quotation ends here.",
						bodyHtml: null,
						attachments: [],
						recipients: [],
						systemTagIds: [],
					},
				],
			})),
		drafts: procedure.query(() => []),
		status: procedure.query(() => ({
			connected: true,
			email,
			canSend: true,
			sources: [{ source: "gmail", connected: false }],
		})),
		mailCounts: procedure.input(z.unknown()).query(() => [
			{ path: "inbox", kind: "INBOX", total: 1, unread: 1 },
			...["CUSTOMER", "COLLEAGUE", "ADDRESS_BOOK", "OTHER"].map((path) => ({
				path,
				kind: "IDENTITY",
				total: 1,
				unread: 1,
			})),
		]),

		draft: procedure
			.input(draftInput)
			.query(({ ctx, input }) => requireDraft(ctx.session, input.draftId)),
		saveDraft: procedure
			.input(saveDraftInput)
			.mutation(({ ctx, input }) => save(ctx.session, input)),
		deleteDraft: procedure
			.input(deleteDraftInput)
			.mutation(({ ctx, input }) => {
				compareDraft(
					ctx.session,
					requireDraft(ctx.session, input.draftId),
					input.expectedContentVersion,
				);
				ctx.session.drafts.delete(input.draftId);
				return { deleted: true };
			}),
		zohoStatus: procedure.query(() => ({
			email,
			canSend: true,
			connected: true,
			folders: [],
		})),
		mailRuntime: procedure.query(({ ctx }) => ({
			sendingEnabled: true,
			automaticSync: false,
			intervalSeconds: 300,
			aiAvailable: ctx.session.aiAvailable,
		})),
		recipientSuggestions: procedure
			.input(recipientSuggestionInput)
			.query(() => []),
		sendDraft: blocked("blockedSend"),
		addDraftAttachment: blocked("blockedUpload"),
		removeDraftAttachment: blocked("blockedUpload"),
		assistMail: blocked("blockedOther"),
		applyLibrary: blocked("blockedOther"),
	}),
	access: t.router({
		me: procedure.query(() => ({
			userId: actorId,
			enabled: false,
			grants: [],
			roleIds: [],
			teamIds: [],
			managedTeamIds: [],
		})),

		mailboxes: procedure.query(() => [
			{
				ownerId: actorId,
				email,
				own: true,
				canRead: true,
				canSend: true,
				canDownload: true,
			},
		]),
		chooseSender: blocked("blockedOther"),
	}),
	mailAccounts: t.router({
		list: procedure.query(() => ({
			configured: true,
			items: [
				{
					id: accountId,
					ownerId: actorId,
					email,
					label: "Memory own mailbox",
					owned: true,
					provider: "ZOHO",
					enabled: true,
					legacyDefault: true,
					version: 0,
					canRead: true,
					canSend: true,
					canDownload: true,
					aliases: [],
					status: "IDLE",
				},
			],
		})),
		selectSender: procedure
			.input(selectMailboxSenderInput)
			.mutation(({ ctx, input }) => {
				const previous = requireDraft(ctx.session, input.draftId);
				compareDraft(ctx.session, previous, input.contentVersion);
				if (input.accountId !== accountId || input.aliasId !== null)
					throw new TRPCError({ code: "FORBIDDEN" });
				const next = {
					...previous,
					senderAccountId: accountId,
					senderAliasId: null,
				};
				const draft = { ...next, contentVersion: fingerprint(next) };
				ctx.session.drafts.set(draft.id, draft);
				return draft;
			}),
	}),
	mailPush: t.router({ publicKey: procedure.query(() => null) }),
	mailSettings: t.router({
		options: procedure.query(() => ({ accounts: [], templates: [] })),
		savePreferences: procedure.input(z.unknown()).mutation(({ ctx, input }) => {
			ctx.session.preferences = {
				...ctx.session.preferences,
				...(input as { settings: Partial<MailPreferences> }).settings,
			};
			return { saved: true };
		}),

		preferences: procedure
			.input(mailboxAccountScopeInput)
			.query(({ ctx, input }) => {
				if (input.mailboxAccountId && input.mailboxAccountId !== accountId)
					throw new TRPCError({ code: "FORBIDDEN" });
				const defaults = {
					...ctx.session.preferences,
					defaultCc: ["cc@example.test"],
					defaultBcc: ["bcc@example.test"],
					defaultTracking: true,
					pasteFormat: ctx.session.pasteFormat,
				};
				return {
					mailboxAccountId: input.mailboxAccountId ?? null,
					version: 0,
					defaults,
					override: {},
					effective: defaults,
					hasOverride: false,
				};
			}),
		quickTexts: procedure.input(z.unknown()).query(() => []),
		quickText: procedure.input(z.unknown()).query(() => {
			throw new TRPCError({ code: "NOT_FOUND" });
		}),
	}),
	mailAutomation: t.router({
		jobsList: procedure.query(() => ({
			bulk: [
				{
					id: "synthetic-bulk",
					subject: "Synthetic bulk task",
					status: "ACTIVE",
					version: 0,
					contentHidden: false,
					total: 2,
					counts: { SENT: 1, FAILED: 1, REVIEW: 0 },
					intervalSeconds: 30,
					createdAt: "2026-10-10T00:00:00Z",
				},
			],
			jobs: [
				{
					id: "synthetic-job",
					bulkId: "synthetic-bulk",
					draftId: "compose-defaults-new",
					contentHidden: false,
					canCancel: false,
					status: "FAILED",
					version: 0,
					draft: {
						subject: "Synthetic failed individual",
						to: ["buyer@example.test"],
						sentAt: null,
					},
					expectedSender: email,
					scheduledAt: "2026-10-10T00:00:00Z",
					lastError: "Synthetic rejection",
				},
			],
		})),
		bulkItems: procedure
			.input(z.unknown())
			.query(() => ({ items: [], nextCursor: null })),
		trackingListPage: procedure
			.input(z.unknown())
			.query(() => ({ items: [], nextCursor: null })),

		capabilities: procedure.query(() => ({
			tracking: true,
			queueEnabled: false,
		})),
		scheduleSend: blocked("blockedSchedule"),
		bulkSend: blocked("blockedSchedule"),
	}),
	mailLibrary: t.router({
		settings: procedure.query(() => ({
			canManageTeam: false,
			signature: null,
		})),
		templates: procedure
			.input(z.unknown())
			.query(() => ({ rows: [], nextCursor: null })),
		images: procedure.query(() => []),
		uploadImage: blocked("blockedUpload"),
		saveSignature: blocked("blockedOther"),
		saveTemplate: blocked("blockedOther"),
		removeSignature: blocked("blockedOther"),
		removeTemplate: blocked("blockedOther"),
		removeImage: blocked("blockedUpload"),
		previewTemplate: blocked("blockedOther"),
	}),
});

const build = await Bun.build({
	entrypoints: [
		new URL("./mail-priority.browser.tsx", import.meta.url).pathname.replace(
			/^\/([A-Z]:)/,
			"$1",
		),
	],
	target: "browser",
	define: { "process.env": JSON.stringify({ NODE_ENV: "production" }) },
	minify: false,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const script = build.outputs.find((output) => output.path.endsWith(".js"));
if (!script) throw new Error("Browser bundle missing");

const componentStyles = await Promise.all(
	build.outputs
		.filter((output) => output.path.endsWith(".css"))
		.map((output) => output.text()),
);
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: Bun.argv.includes("--ephemeral") ? 0 : 9437,
	async fetch(request) {
		const url = new URL(request.url);
		if (
			url.pathname === "/" ||
			url.pathname === "/qa/mail" ||
			url.pathname === "/qa/mail/compose"
		) {
			const requestedPaste = url.searchParams.get("paste");
			const pasteFormat =
				MAIL_PASTE_FORMATS.find((item) => item === requestedPaste) ??
				"preserve";
			const session = newSession(pasteFormat);
			session.preferences.readingMode =
				url.searchParams.get("readingMode") === "list" ? "list" : "split";
			session.preferences.composeInNewWindow =
				url.searchParams.get("popup") === "1";
			session.preferences.spellCheck = url.searchParams.get("spell") !== "0";
			session.preferences.attachmentReminder =
				url.searchParams.get("reminder") !== "0";
			session.preferences.showAiEntry = url.searchParams.get("ai") !== "0";
			session.preferences.bulkView =
				url.searchParams.get("bulkView") === "messages" ? "messages" : "tasks";
			session.preferences.bulkMailPlacement =
				url.searchParams.get("bulkPlacement") === "separate"
					? "separate"
					: "sent";
			session.aiAvailable = url.searchParams.get("capability") !== "0";
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			const page = url.pathname.endsWith("/compose")
				? "window"
				: (url.searchParams.get("mode") ?? "compose");
			const layout =
				url.searchParams.get("layout") === "dialog" ? "dialog" : "inline";
			return new Response(
				`<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Isolated compose defaults and paste</title>${stylesheetPath ? '<link rel="stylesheet" href="/styles.css">' : ""}<style>body{margin:0}main{max-width:1100px;margin:auto;padding:16px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}button{cursor:pointer}.fixture-controls{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.fixture-debug{margin:12px 0;padding:12px;border:1px solid #ddd;border-radius:6px}.fixture-editor{margin:12px 0}</style></head><body><div id="root" data-page="${page}" data-language="${language}" data-paste="${pasteFormat}" data-layout="${layout}" data-token="${token}" data-session="${session.id}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: {
						"content-type": "text/html;charset=utf-8",
						"cache-control": "no-store",
					},
				},
			);
		}
		if (url.pathname === "/styles.css" && stylesheetPath)
			return new Response(
				[await Bun.file(stylesheetPath).text(), ...componentStyles].join("\n"),
				{
					headers: { "content-type": "text/css;charset=utf-8" },
				},
			);
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		if (
			url.pathname === "/shutdown" &&
			request.method === "POST" &&
			request.headers.get("x-fixture-token") === token
		) {
			sessions.clear();
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 200);
			return Response.json({ cleaned: true, database: "none" });
		}
		const session = sessions.get(
			request.headers.get("x-fixture-session") ?? "",
		);
		if (request.headers.get("x-fixture-token") !== token || !session)
			return new Response("Fixture session required", { status: 403 });
		if (url.pathname === "/probe")
			return Response.json({
				database: "none",
				providerSending: false,
				sessionId: session.id,
				actorId,
				ownedAccountId: accountId,
				pasteFormat: session.pasteFormat,
				saves: session.saves,
				conflicts: session.conflicts,
				blockedSend: session.blockedSend,
				blockedSchedule: session.blockedSchedule,
				blockedUpload: session.blockedUpload,
				blockedOther: session.blockedOther,
				queryInputs: session.queryInputs,
				preferences: session.preferences,
				queries: session.queries,
				mutations: session.mutations,
				drafts: [...session.drafts.values()],
			});
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({ session }),
			});
		return new Response("Not found", { status: 404 });
	},
});
console.log(
	JSON.stringify({
		url: server.url.toString(),
		database: "none",
		providerSending: false,
		stylesheet: stylesheetPath ?? null,
	}),
);
