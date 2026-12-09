import { createHash } from "node:crypto";
import {
	MAX_MAIL_ATTACHMENT_BYTES,
	MAX_MAIL_ATTACHMENTS_BYTES,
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
	draftAttachmentInput,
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
	id: string;
	pasteFormat: MailPreferences["pasteFormat"];
	drafts: Map<string, Draft>;
	files: Map<string, string> | null;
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
	const body = kind === "new" ? "Saved new draft body" : "Saved old draft body";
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

function newSession(
	pasteFormat: MailPreferences["pasteFormat"],
	allowUpload: boolean,
): Session {
	const session: Session = {
		id: crypto.randomUUID(),
		pasteFormat,
		files: allowUpload ? new Map() : null,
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
	const rendered = renderMailDocument(
		document,
		previous.attachments.flatMap((file) =>
			file.contentId && file.mimeType
				? [
						{
							id: file.contentId.split("@")[0]!,
							cid: file.contentId,
							mimeType: file.mimeType,
						},
					]
				: [],
		),
	);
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
const procedure = t.procedure.use(async ({ ctx, path, type, next }) => {
	if (type === "query")
		ctx.session.queries[path] = (ctx.session.queries[path] ?? 0) + 1;
	const result = await next();
	if (type === "mutation") {
		ctx.session.mutations.push({
			path,
			result: result.ok ? "OK" : result.error.code,
		});
		ctx.session.mutations = ctx.session.mutations.slice(-60);
	}
	return result;
});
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
	google: t.router({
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
		})),
		mailRuntime: procedure.query(() => ({
			sendingEnabled: false,
			automaticSync: false,
			intervalSeconds: 300,
			aiAvailable: false,
		})),
		recipientSuggestions: procedure
			.input(recipientSuggestionInput)
			.query(() => []),
		sendDraft: blocked("blockedSend"),
		addDraftAttachment: procedure
			.input(draftAttachmentInput)
			.mutation(({ ctx, input }) => {
				const { files } = ctx.session;
				if (!files) {
					ctx.session.blockedUpload++;
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "This memory fixture blocks this action.",
					});
				}
				const draft = requireDraft(ctx.session, input.draftId);
				const previous = draft.attachments.find(
					(file) =>
						file.filename === input.filename &&
						file.mimeType === input.mimeType &&
						Boolean(file.contentId) === Boolean(input.inline) &&
						files.get(file.id) === input.contentBase64,
				);
				if (previous) return previous;
				const size = Buffer.from(input.contentBase64, "base64").length;
				if (
					!size ||
					size > MAX_MAIL_ATTACHMENT_BYTES ||
					draft.attachments.reduce((total, file) => total + file.size, 0) +
						size >
						MAX_MAIL_ATTACHMENTS_BYTES
				)
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "Attachment size limit.",
					});
				const id = crypto.randomUUID();
				const file = {
					id,
					filename: input.filename,
					mimeType: input.mimeType ?? null,
					size,
					contentId: input.inline ? `${id}@crm.local` : null,
				};
				files.set(id, input.contentBase64);
				draft.attachments.push(file);
				return file;
			}),
		removeDraftAttachment: blocked("blockedUpload"),
		assistMail: blocked("blockedOther"),
		applyLibrary: blocked("blockedOther"),
	}),
	access: t.router({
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
	mailSettings: t.router({
		preferences: procedure
			.input(mailboxAccountScopeInput)
			.query(({ ctx, input }) => {
				if (input.mailboxAccountId && input.mailboxAccountId !== accountId)
					throw new TRPCError({ code: "FORBIDDEN" });
				const defaults = {
					...defaultMailPreferences(),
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
		new URL(
			"./mail-compose-defaults.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env": JSON.stringify({ NODE_ENV: "production" }) },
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
			const requestedPaste = url.searchParams.get("paste");
			const pasteFormat =
				MAIL_PASTE_FORMATS.find((item) => item === requestedPaste) ??
				"preserve";
			const session = newSession(
				pasteFormat,
				url.searchParams.get("upload") === "fixture",
			);
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			const page = url.pathname === "/editor" ? "editor" : "compose";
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
			return new Response(Bun.file(stylesheetPath), {
				headers: { "content-type": "text/css;charset=utf-8" },
			});
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname.startsWith("/api/mail/attachments/draft/")) {
			const [draftId, assetId] = url.pathname
				.slice("/api/mail/attachments/draft/".length)
				.split("/");
			for (const session of sessions.values()) {
				const file =
					draftId &&
					session.drafts
						.get(draftId)
						?.attachments.find(
							(item) => item.contentId === `${assetId}@crm.local`,
						);
				const bytes = file && session.files?.get(file.id);
				if (file && bytes && file.mimeType)
					return new Response(Buffer.from(bytes, "base64"), {
						headers: { "content-type": file.mimeType },
					});
			}
		}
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
