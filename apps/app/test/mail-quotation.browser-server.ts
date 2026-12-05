import { createHash } from "node:crypto";
import {
	applyMailDefaultFormatting,
	plainMailDocument,
	readMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import { defaultMailPreferences } from "@crm/db/mail-preferences";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";
import { dealIdInput } from "../../api/src/deals/deals.contracts";
import {
	deleteDraftInput,
	draftInput,
	recipientSuggestionInput,
	type SaveDraftInput,
	saveDraftInput,
} from "../../api/src/google/google.contracts";
import { selectMailboxSenderInput } from "../../api/src/mail-accounts/mail-accounts.contracts";
import { mailboxAccountScopeInput } from "../../api/src/mail-settings/mail-settings.contracts";
import type { RouterInputs, RouterOutputs } from "../lib/trpc/types";

type Draft = RouterOutputs["google"]["draft"];
type StartInput = RouterInputs["google"]["startCompose"];
type Scenario = "success" | "denied" | "slow" | "body-only" | "copy-recovery";
type Session = {
	id: string;
	scenario: Scenario;
	drafts: Map<string, Draft>;
	createdDrafts: Draft[];
	starts: StartInput[];
	saves: SaveDraftInput[];
	conflicts: number;
	blockedSend: number;
	blockedSchedule: number;
	blockedUpload: number;
	blockedOther: number;
	queries: Record<string, number>;
	mutations: { path: string; result: string }[];
};
const actorId = "quotation-memory-actor";
const accountId = "quotation-memory-default-account";
const email = "quote-sender@example.test";
const legacyEmail = "legacy-owner@example.test";
const token = crypto.randomUUID();
const sessions = new Map<string, Session>();
const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const copyRecovery = Bun.argv.includes("--copy-recovery");
const nativeClipboard = Bun.argv.includes("--native-clipboard");
if (nativeClipboard && !copyRecovery)
	throw new Error(
		"Native clipboard requires the explicit copy recovery fixture.",
	);
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing stylesheet after --stylesheet.");
const stamp = "2026-10-08T00:00:00.000Z";
const inquiry: RouterOutputs["deals"]["byId"] = {
	id: "quotation-memory-inquiry",
	name: "Memory stainless fittings inquiry",
	leadSource: null,
	inquiryNo: "MEM-INQ-001",
	stage: "QUOTED",
	stageChangedAt: stamp,
	inquiryReceivedAt: stamp,
	createdAt: stamp,
	amountCents: 24000,
	currency: "USD",
	expectedOrderDate: null,
	requiredDeliveryDate: null,
	productSummary: "Stainless fittings",
	specification: "316 stainless steel",
	quantity: "20",
	unit: "PCS",
	targetPriceCents: null,
	incoterm: "FOB",
	originPort: "Shanghai",
	destinationPort: "Seattle",
	paymentTerms: "30% deposit",
	quoteValidUntil: "2026-12-31T00:00:00.000Z",
	quotedAt: null,
	closedAt: null,
	closedReason: null,
	score: null,
	scoreSummary: null,
	scoredAt: null,
	forecastContext: null,
	forecastContextManual: null,
	forecastUpdatedAt: null,
	company: {
		id: "quotation-memory-company",
		name: "Memory buyer company",
		domain: "buyer.example.test",
		industry: "Manufacturing",
		iconUrl: null,
		iconDarkUrl: null,
		iconTone: null,
		logoUrl: null,
		poolState: "PRIVATE",
	},
	owner: { id: actorId, name: "Memory seller", email, image: null },
	emailThreads: [],
	contacts: [
		{
			id: "quotation-memory-buyer",
			firstName: "Alice",
			lastName: "Buyer",
			nickname: null,
			email: "buyer@example.test",
			title: "Purchasing",
			imageUrl: null,
			role: "buyer",
		},
	],
	quotations: [
		{
			id: "quotation-memory-quote",
			quoteNumber: "MEM-Q-001",
			updatedAt: stamp,
			version: 2,
			status: "DRAFT",
			currency: "USD",
			incoterm: "FOB",
			originPort: "Shanghai",
			destinationPort: "Seattle",
			paymentTerms: "30% deposit",
			leadTimeDays: 14,
			validUntil: "2026-12-31T00:00:00.000Z",
			customerReference: null,
			quotationDate: null,
			paymentNetDays: null,
			deliveryTerms: null,
			packingRequirements: null,
			grossProfit: null,
			notes: "Memory quotation only",
			subtotalCents: 24000,
			totalCents: 24000,
			sentAt: null,
			createdAt: stamp,
			items: [
				{
					id: "quotation-memory-line",
					productName: "Stainless fitting",
					sku: "MEM-316",
					specification: "316 stainless steel",
					quantity: 20,
					unit: "PCS",
					unitPriceCents: 1200,
					lineTotalCents: 24000,
					unitPrice: "12",
					lineTotal: "240",
					costAmount: null,
					costCurrency: null,
					productId: null,
					notes: null,
				},
			],
		},
	],
};
const preferences = {
	...defaultMailPreferences(),
	fontFamily: "Arial" as const,
	fontSize: 20 as const,
	fontColor: "#006B4F" as const,
	defaultSenderMailboxAccountId: accountId,
	defaultCc: ["buyer@example.test", email, "cc@example.test"],
	defaultBcc: ["cc@example.test", "bcc@example.test"],
	defaultTracking: true,
};
const startInput = z.object({
	mode: z.literal("NEW"),
	initialMessage: saveDraftInput
		.pick({ to: true, subject: true, body: true })
		.optional(),
	quotation: z
		.object({
			id: z.literal("quotation-memory-quote"),
			version: z.literal(2),
			updatedAt: z.literal(stamp),
		})
		.optional(),
});

function fingerprint(draft: Omit<Draft, "contentVersion">) {
	return createHash("sha256").update(JSON.stringify(draft)).digest("hex");
}
function requireDraft(session: Session, id: string) {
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
function createDraft(input: z.infer<typeof startInput>): Draft {
	const initialMessage = input.initialMessage ?? {
		to: [{ email: "buyer@example.test", name: "Alice Buyer" }],
		subject: "Quotation MEM-Q-001 — Stainless fittings",
		body: "Dear Alice,\nThank you for your inquiry. Please find our offer attached and below.\nQuotation No.: MEM-Q-001 (v2)\nStainless fitting (316 stainless steel)\n20 PCS × USD 12.00 = USD 240.00\nTotal: USD 240.00\nTerms: FOB Shanghai Seattle\nPayment: 30% deposit\nLead time: 14 days\nValid until: 2026-12-31\nMemory quotation only\nBest regards,\nMemory seller workspace",
	};
	const seen = new Set<string>();
	const to = initialMessage.to.flatMap((address) => {
		const normalized = address.email.trim().toLowerCase();
		if (seen.has(normalized)) return [];
		seen.add(normalized);
		return [{ email: normalized, name: address.name ?? null }];
	});
	const recipients = (values: string[]) =>
		values.flatMap((value) => {
			if (seen.has(value)) return [];
			seen.add(value);
			return [{ email: value, name: null }];
		});
	const cc = recipients(preferences.defaultCc);
	const bcc = recipients(preferences.defaultBcc);
	const document = applyMailDefaultFormatting(
		plainMailDocument(initialMessage.body),
		preferences,
	);
	document.content.push({
		type: "signature",
		attrs: { key: "quotation-memory-signature-0" },
		content: plainMailDocument("Memory personal signature — Seller").content,
	});
	const rendered = renderMailDocument(document);
	const base: Omit<Draft, "contentVersion"> = {
		id: crypto.randomUUID(),
		senderOwnerId: null,
		senderAccountId: accountId,
		senderAliasId: null,
		trackingRequested: true,
		readReceiptRequested: false,
		urgent: false,
		markPending: false,
		privateNote: null,
		threadId: null,
		inReplyTo: null,
		references: null,
		to,
		cc,
		bcc,
		subject: initialMessage.subject,
		body: rendered.text,
		editorDocument: document,
		bodyHtml: rendered.html,
		composeMode: "NEW",
		originMessageId: null,
		status: "DRAFT",
		submissionOutcome: null,
		lastError: null,
		sentMessageId: null,
		sentFrom: null,
		sentAt: null,
		createdAt: stamp,
		updatedAt: stamp,
		attachments: input.quotation
			? [
					{
						id: "quotation-memory-pdf",
						filename: "MEM-Q-001-v2.pdf",
						mimeType: "application/pdf",
						size: 2048,
					},
				]
			: [],
	};
	return { ...base, contentVersion: fingerprint(base) };
}
function save(session: Session, input: SaveDraftInput) {
	if (session.scenario === "copy-recovery")
		throw new TRPCError({ code: "CONFLICT", message: "Memory draft changed." });
	const previous = requireDraft(session, input.draftId ?? "");
	compareDraft(session, previous, input.expectedContentVersion);
	const document = readMailDocument(
		input.editorDocument ?? plainMailDocument(input.body),
	);
	const rendered = renderMailDocument(document);
	const { contentVersion: _version, ...prior } = previous;
	const next: Omit<Draft, "contentVersion"> = {
		...prior,
		to: input.to.map((item) => ({ ...item, name: item.name ?? null })),
		cc: input.cc.map((item) => ({ ...item, name: item.name ?? null })),
		bcc: input.bcc.map((item) => ({ ...item, name: item.name ?? null })),
		subject: input.subject,
		body: rendered.text,
		bodyHtml: rendered.html,
		editorDocument: document,
		trackingRequested: input.trackingRequested ?? previous.trackingRequested,
		updatedAt: new Date().toISOString(),
	};
	const draft = { ...next, contentVersion: fingerprint(next) };
	session.drafts.set(draft.id, draft);
	session.saves.push(input);
	return draft;
}

const t = initTRPC.context<{ session: Session }>().create();
const procedure = t.procedure.use(async ({ ctx, path, type, next }) => {
	if (type === "query")
		ctx.session.queries[path] = (ctx.session.queries[path] ?? 0) + 1;
	const result = await next();
	if (type === "mutation")
		ctx.session.mutations.push({
			path,
			result: result.ok ? "OK" : result.error.code,
		});
	return result;
});
const blocked = (
	kind: "blockedSend" | "blockedSchedule" | "blockedUpload" | "blockedOther",
) =>
	procedure.input(z.unknown()).mutation(({ ctx }) => {
		ctx.session[kind]++;
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Quotation fixture blocks this action.",
		});
	});
const router = t.router({
	workspace: t.router({
		get: procedure.query(() => ({ name: "Memory Export Co" })),
	}),
	deals: t.router({
		byId: procedure.input(dealIdInput).query(({ input }) => {
			if (input.id !== inquiry.id) throw new TRPCError({ code: "NOT_FOUND" });
			return inquiry;
		}),
		setQuotationStatus: blocked("blockedOther"),
		convertQuotationToOrder: blocked("blockedOther"),
		createQuotation: blocked("blockedOther"),
		updateQuotation: blocked("blockedOther"),
		deleteQuotation: blocked("blockedOther"),
	}),
	google: t.router({
		startCompose: procedure
			.input(startInput)
			.mutation(async ({ ctx, input }) => {
				ctx.session.starts.push(input);
				if (ctx.session.scenario === "slow") await Bun.sleep(6000);
				if (ctx.session.scenario === "denied")
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "Memory creation denied.",
					});
				const draft = createDraft(input);
				ctx.session.drafts.set(draft.id, draft);
				ctx.session.createdDrafts.push(draft);
				return {
					draft,
					notices: [],
					preferences,
				} satisfies RouterOutputs["google"]["startCompose"];
			}),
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
			email: legacyEmail,
			canSend: true,
			connected: true,
		})),
		mailRuntime: procedure.query(({ ctx }) => ({
			sendingEnabled: false,
			automaticSync: false,
			intervalSeconds: 300,
			aiAvailable: false,
			quotationPdfAvailable: ctx.session.scenario !== "body-only",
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
		mailboxes: procedure.query(() => [
			{
				ownerId: actorId,
				email: legacyEmail,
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
					label: "Memory quotation mailbox",
					owned: true,
					provider: "ZOHO",
					enabled: true,
					legacyDefault: false,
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
				const draft = requireDraft(ctx.session, input.draftId);
				compareDraft(ctx.session, draft, input.contentVersion);
				if (input.accountId !== accountId || input.aliasId !== null)
					throw new TRPCError({ code: "FORBIDDEN" });
				return draft;
			}),
	}),
	mailSettings: t.router({
		preferences: procedure
			.input(mailboxAccountScopeInput)
			.query(({ input }) => {
				if (input.mailboxAccountId && input.mailboxAccountId !== accountId)
					throw new TRPCError({ code: "FORBIDDEN" });
				return {
					mailboxAccountId: input.mailboxAccountId ?? null,
					version: 0,
					defaults: preferences,
					override: {},
					effective: preferences,
					hasOverride: false,
				};
			}),
		quickTexts: procedure.input(z.unknown()).query(() => []),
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
			copyRecovery
				? "./mail-copy-recovery.browser.tsx"
				: "./mail-quotation.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const script = build.outputs.find((output) => output.path.endsWith(".js"));
if (!script) throw new Error("Quotation bundle missing.");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/") {
			const scenario: Scenario = copyRecovery
				? "copy-recovery"
				: url.searchParams.get("scenario") === "denied"
					? "denied"
					: url.searchParams.get("scenario") === "slow"
						? "slow"
						: url.searchParams.get("scenario") === "body-only"
							? "body-only"
							: "success";
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			const session: Session = {
				id: crypto.randomUUID(),
				scenario,
				drafts: new Map(),
				createdDrafts: [],
				starts: [],
				saves: [],
				conflicts: 0,
				blockedSend: 0,
				blockedSchedule: 0,
				blockedUpload: 0,
				blockedOther: 0,
				queries: {},
				mutations: [],
			};
			sessions.set(session.id, session);
			if (copyRecovery) {
				const draft = createDraft({
					mode: "NEW",
					initialMessage: {
						to: [{ email: "buyer@example.test", name: "恢复测试联系人" }],
						subject: "复制恢复测试主题",
						body: "初始测试正文",
					},
				});
				draft.attachments = [
					{
						id: "copy-recovery-attachment",
						filename: "恢复测试附件.pdf",
						mimeType: "application/pdf",
						size: 2048,
					},
				];
				session.drafts.set(draft.id, draft);
				session.createdDrafts.push(draft);
			}
			return new Response(
				`<!doctype html><html lang="${language}" translate="no"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Actual mail memory verification</title>${stylesheetPath ? '<link rel="stylesheet" href="/styles.css">' : ""}<style>body{margin:0}main{max-width:1100px;margin:auto;padding:16px}.fixture-controls{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}.fixture-debug{margin-top:16px}pre{font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body><div id="root" data-token="${token}" data-session="${session.id}" data-language="${language}" data-scenario="${scenario}" data-native-clipboard="${nativeClipboard}" data-draft="${session.createdDrafts[0]?.id ?? ""}"></div><script type="module" src="/bundle.js"></script></body></html>`,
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
				scenario: session.scenario,
				actorId,
				ownedAccountId: accountId,
				starts: session.starts,
				saves: session.saves,
				conflicts: session.conflicts,
				blockedSend: session.blockedSend,
				blockedSchedule: session.blockedSchedule,
				blockedUpload: session.blockedUpload,
				blockedOther: session.blockedOther,
				queries: session.queries,
				mutations: session.mutations,
				drafts: [...session.drafts.values()],
				createdDrafts: session.createdDrafts,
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
