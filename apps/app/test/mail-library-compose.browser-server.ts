import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";
import { AccessService } from "../../api/src/access/access.service";
import { EmailDraftService } from "../../api/src/google/email-draft.service";
import {
	deleteDraftInput,
	draftInput,
	saveDraftInput,
} from "../../api/src/google/google.contracts";
import {
	mailCollisionInput,
	mailCollisions,
} from "../../api/src/google/mail-collision";
import {
	applyLibraryInput,
	MailComposeService,
	startComposeInput,
} from "../../api/src/google/mail-compose.service";
import { MailAccountsService } from "../../api/src/mail-accounts/mail-accounts.service";
import {
	libraryIdInput,
	libraryListInput,
	signatureSaveInput,
	templateDeleteInput,
	templatePreviewInput,
	templateSaveInput,
} from "../../api/src/mail-library/mail-library.contracts";
import { MailLibraryService } from "../../api/src/mail-library/mail-library.service";
import { mailAutoReplyScopeInput } from "../../api/src/mail-settings/mail-auto-reply.contracts";
import { MailAutoReplyService } from "../../api/src/mail-settings/mail-auto-reply.service";
import {
	mailboxAccountScopeInput,
	quickTextInput,
	quickTextListInput,
	removeQuickTextInput,
	resetAccountPreferencesInput,
	savePreferencesInput,
	saveQuickTextInput,
} from "../../api/src/mail-settings/mail-settings.contracts";
import { MailSettingsService } from "../../api/src/mail-settings/mail-settings.service";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(database.pathname) ||
	process.env.MAIL_SENDING_ENABLED !== "false"
)
	throw new Error("Owned temporary database with sending disabled required");
if (await db.user.count())
	throw new Error("Empty owned temporary database required");
const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing stylesheet after --stylesheet.");

const token = crypto.randomUUID();
const userId = `m13-seller-${token.slice(0, 8)}`;
const alpha = `m13-alpha-${token.slice(0, 8)}`;
const beta = `m13-beta-${token.slice(0, 8)}`;
const sourceMessageId = `m13-source-${token.slice(0, 8)}`;
const blocked: Record<string, number> = {};
const mutations: { path: string; result: string }[] = [];
await db.user.create({
	data: {
		id: userId,
		name: "M13 Seller",
		email: `${userId}@example.test`,
		emailVerified: true,
	},
});
await ensureWorkspaceMembership(userId);
for (const [id, label] of [
	[alpha, "Alpha 邮箱"],
	[beta, "Beta 邮箱"],
] as const)
	await db.mailboxAccount.create({
		data: {
			id,
			userId,
			provider: "ZOHO",
			email: `${id}@example.test`,
			label,
			smtpHost: "smtp.invalid",
			encryptedPassword: "fixture-placeholder-never-decrypted",
		},
	});
const sentAt = new Date("2026-10-12T08:00:00.000Z");
await db.emailThread.create({
	data: {
		id: `${sourceMessageId}-thread`,
		rootMessageId: `<${sourceMessageId}@buyer.example.test>`,
		subject: "回复: 询价 316 fittings",
		firstMessageAt: sentAt,
		lastMessageAt: sentAt,
		messageCount: 1,
	},
});
await db.emailMessage.create({
	data: {
		id: sourceMessageId,
		threadId: `${sourceMessageId}-thread`,
		rfcMessageId: `<${sourceMessageId}@buyer.example.test>`,
		direction: "INBOUND",
		fromEmail: "buyer@buyer.example.test",
		fromName: "Buyer Fixture",
		recipients: [{ kind: "to", email: `${alpha}@example.test` }],
		replyTo: [{ email: "buyer@buyer.example.test", name: "Buyer Fixture" }],
		subject: "回复: 询价 316 fittings",
		snippet: "Original buyer question",
		body: "Original buyer question",
		sentAt,
		syncs: {
			create: {
				userId,
				source: "zoho",
				inbox: true,
				direction: "INBOUND",
				mailboxAccountId: alpha,
				mailboxAddress: `${alpha}@example.test`,
			},
		},
	},
});

const library = new MailLibraryService(db);
const settings = new MailSettingsService(db, library);
const drafts = new EmailDraftService(
	db,
	{
		send: async () => {
			blocked.smtp = (blocked.smtp ?? 0) + 1;
			throw new Error("SMTP disabled in fixture");
		},
	} as never,
	{} as never,
);
const composer = new MailComposeService(db, drafts, library, settings);
const accounts = new MailAccountsService(
	db,
	{ isConfigured: () => true } as never,
	{} as never,
	{} as never,
	{} as never,
	{} as never,
	{} as never,
);
const autoReplies = new MailAutoReplyService(db);
const access = new AccessService(db);

function translate(error: unknown): never {
	if (error instanceof TRPCError) throw error;
	const status = (
		error as { getStatus?: () => number } | undefined
	)?.getStatus?.();
	if (status && error instanceof Error) {
		throw new TRPCError({
			code:
				status === 400
					? "BAD_REQUEST"
					: status === 403
						? "FORBIDDEN"
						: status === 404
							? "NOT_FOUND"
							: status === 409
								? "CONFLICT"
								: "INTERNAL_SERVER_ERROR",
			message: error.message,
		});
	}
	throw error;
}
const t = initTRPC.create();
const procedure = t.procedure.use(async ({ path, type, next }) => {
	const result = await next();
	if (type === "mutation")
		mutations.push({ path, result: result.ok ? "OK" : result.error.code });
	return result;
});
const run = async <T>(work: () => Promise<T>) => {
	try {
		return await work();
	} catch (error) {
		translate(error);
	}
};
const deny = (name: string) =>
	procedure.input(z.unknown()).mutation(() => {
		blocked[name] = (blocked[name] ?? 0) + 1;
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "This fixture blocks sending, scheduling and uploads.",
		});
	});
const router = t.router({
	workspace: t.router({
		get: procedure.query(() => ({ name: "M13 Export Co" })),
	}),
	deals: t.router({
		setQuotationStatus: deny("setQuotationStatus"),
		convertQuotationToOrder: deny("convertQuotationToOrder"),
		createQuotation: deny("createQuotation"),
		updateQuotation: deny("updateQuotation"),
		deleteQuotation: deny("deleteQuotation"),
	}),
	access: t.router({
		me: procedure.query(() => run(() => access.effective(userId))),
		mailboxes: procedure.query(() => run(() => access.mailboxes(userId))),
		chooseSender: deny("chooseSender"),
	}),
	mailAccounts: t.router({
		list: procedure.query(() => run(() => accounts.list(userId))),
		selectSender: deny("selectSender"),
	}),
	google: t.router({
		zohoStatus: procedure.query(() => ({
			email: null,
			canSend: false,
			connected: false,
		})),
		mailRuntime: procedure.query(() => ({
			sendingEnabled: false,
			automaticSync: false,
			intervalSeconds: 300,
			aiAvailable: false,
		})),
		recipientSuggestions: procedure.input(z.unknown()).query(() => []),
		mailCollisions: procedure
			.input(mailCollisionInput)
			.query(({ input }) => run(() => mailCollisions(db, userId, input))),
		startCompose: procedure
			.input(startComposeInput)
			.mutation(({ input }) => run(() => composer.start(input, userId))),
		applyLibrary: procedure
			.input(applyLibraryInput)
			.mutation(({ input }) => run(() => composer.apply(input, userId))),
		drafts: procedure.query(() => run(() => drafts.list(userId))),
		draft: procedure
			.input(draftInput)
			.query(({ input }) => run(() => drafts.get(input.draftId, userId))),
		saveDraft: procedure
			.input(saveDraftInput)
			.mutation(({ input }) => run(() => drafts.save(input, userId))),
		deleteDraft: procedure
			.input(deleteDraftInput)
			.mutation(({ input }) =>
				run(() =>
					drafts.remove(
						input.draftId,
						userId,
						input.expectedContentVersion,
						input.expectedAttachmentIds,
					),
				),
			),
		sendDraft: deny("sendDraft"),
		addDraftAttachment: deny("addDraftAttachment"),
		removeDraftAttachment: deny("removeDraftAttachment"),
		assistMail: deny("assistMail"),
	}),
	mailAutomation: t.router({
		capabilities: procedure.query(() => ({
			tracking: false,
			queueEnabled: false,
		})),
		scheduleSend: deny("scheduleSend"),
		bulkSend: deny("bulkSend"),
	}),
	mailLibrary: t.router({
		settings: procedure.query(() => run(() => library.settings(userId))),
		images: procedure.query(() => run(() => library.images(userId))),
		templates: procedure
			.input(libraryListInput)
			.query(({ input }) => run(() => library.list(input, userId))),
		template: procedure
			.input(libraryIdInput)
			.query(({ input }) => run(() => library.template(input.id, userId))),
		saveSignature: procedure
			.input(signatureSaveInput)
			.mutation(({ input }) => run(() => library.saveSignature(input, userId))),
		removeSignature: procedure
			.input(z.object({ expectedVersion: z.number().int().min(0) }))
			.mutation(({ input }) =>
				run(() => library.removeSignature(input.expectedVersion, userId)),
			),
		saveTemplate: procedure
			.input(templateSaveInput)
			.mutation(({ input }) => run(() => library.saveTemplate(input, userId))),
		removeTemplate: procedure
			.input(templateDeleteInput)
			.mutation(({ input }) =>
				run(() =>
					library.removeTemplate(input.id, input.expectedVersion, userId),
				),
			),
		previewTemplate: procedure
			.input(templatePreviewInput)
			.mutation(({ input }) => run(() => library.preview(input, userId))),
		uploadImage: deny("uploadImage"),
		removeImage: deny("removeImage"),
	}),
	mailSettings: t.router({
		autoReply: procedure
			.input(mailAutoReplyScopeInput)
			.query(({ input }) => run(() => autoReplies.preference(userId, input))),
		saveAutoReply: deny("saveAutoReply"),
		options: procedure.query(() => run(() => settings.options(userId))),
		preferences: procedure
			.input(mailboxAccountScopeInput)
			.query(({ input }) => run(() => settings.preferences(input, userId))),
		savePreferences: procedure
			.input(savePreferencesInput)
			.mutation(({ input }) =>
				run(() => settings.savePreferences(input, userId)),
			),
		resetAccountPreferences: procedure
			.input(resetAccountPreferencesInput)
			.mutation(({ input }) =>
				run(() => settings.resetAccountPreferences(input, userId)),
			),
		quickTexts: procedure
			.input(quickTextListInput)
			.query(({ input }) => run(() => settings.quickTexts(input, userId))),
		quickText: procedure
			.input(quickTextInput)
			.query(({ input }) => run(() => settings.quickText(input, userId))),
		saveQuickText: procedure
			.input(saveQuickTextInput)
			.mutation(({ input }) =>
				run(() => settings.saveQuickText(input, userId)),
			),
		removeQuickText: procedure
			.input(removeQuickTextInput)
			.mutation(({ input }) =>
				run(() => settings.removeQuickText(input, userId)),
			),
	}),
});

async function probe() {
	const [draftRows, templates, signature, preference] = await Promise.all([
		db.emailDraft.findMany({
			where: { userId },
			orderBy: { createdAt: "asc" },
			select: {
				id: true,
				status: true,
				composeMode: true,
				senderAccountId: true,
				subject: true,
				body: true,
				editorDocument: true,
				to: true,
				cc: true,
				bcc: true,
				updatedAt: true,
			},
		}),
		db.mailTemplate.findMany({
			select: {
				id: true,
				name: true,
				subject: true,
				scope: true,
				version: true,
			},
		}),
		db.mailSignature.findUnique({
			where: { userId },
			select: { id: true, version: true },
		}),
		db.mailPreference.findUnique({ where: { userId } }),
	]);
	return {
		database: database.pathname.slice(1),
		providerSending: false,
		userId,
		accounts: { alpha, beta },
		sourceMessageId,
		blocked,
		mutations,
		drafts: draftRows,
		templates,
		signature,
		preference,
	};
}

const build = await Bun.build({
	entrypoints: [
		new URL(
			"./mail-library-compose.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const script = build.outputs.find((output) => output.path.endsWith(".js"));
if (!script) throw new Error("Missing browser bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (
			url.pathname === "/" ||
			url.pathname === "/settings" ||
			url.pathname === "/quotation"
		) {
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			return new Response(
				`<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mail library and compose</title>${stylesheetPath ? '<link rel="stylesheet" href="/styles.css">' : ""}</head><body><div id="root" data-token="${token}" data-page="${url.pathname.slice(1) || "compose"}" data-language="${language}" data-alpha="${alpha}" data-beta="${beta}" data-source="${sourceMessageId}"></div><script type="module" src="/bundle.js"></script></body></html>`,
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
		if (url.pathname === "/styles.css" && stylesheetPath)
			return new Response(Bun.file(stylesheetPath), {
				headers: { "content-type": "text/css;charset=utf-8" },
			});
		if (request.headers.get("x-fixture-token") !== token)
			return new Response("Fixture token required", { status: 403 });
		if (url.pathname === "/probe") return Response.json(await probe());
		if (url.pathname === "/control" && request.method === "POST") {
			const body = (await request.json()) as { mode?: string; id?: string };
			if (body.mode === "freeze-latest") {
				const latest = await db.emailDraft.findFirst({
					where: { userId, status: "DRAFT" },
					orderBy: { updatedAt: "desc" },
				});
				if (!latest) return Response.json({ frozen: 0 });
				await db.emailDraft.update({
					where: { id: latest.id },
					data: { status: "SENDING" },
				});
				return Response.json({ frozen: 1, id: latest.id });
			}
			if (body.mode === "remove-template" && body.id) {
				const removed = await db.mailTemplate.deleteMany({
					where: { id: body.id },
				});
				return Response.json({ removed: removed.count });
			}
			return new Response("Unknown control", { status: 400 });
		}
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (url.pathname === "/shutdown" && request.method === "POST") {
			const result = await probe();
			setTimeout(async () => {
				await db.$disconnect();
				server.stop(true);
				process.exit(0);
			}, 200);
			return Response.json({ stopped: true, final: result });
		}
		return new Response("Not found", { status: 404 });
	},
});
console.log(
	JSON.stringify({
		url: server.url.toString(),
		token,
		database: database.pathname.slice(1),
		providerSending: false,
		stylesheet: stylesheetPath ?? null,
	}),
);
