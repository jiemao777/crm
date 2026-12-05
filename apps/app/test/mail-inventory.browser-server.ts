import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { mailInventoryInput } from "../../api/src/access-hierarchy/mail-inventory.contracts";
import {
	type InventoryPrincipal,
	inventoryCapabilities,
	inventoryMailActions,
} from "../../api/src/access-hierarchy/mail-inventory.logic";
import type { RouterOutputs } from "../lib/trpc/types";

type Inventory = RouterOutputs["accessHierarchy"]["mailInventory"];
type Detail = NonNullable<Inventory["detail"]>;
const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing stylesheet file after --stylesheet.");

const policy = { enabled: true, version: 7 };
let revoked = false;
let mutationAttempts = 0;
const queryCalls: {
	input: ReturnType<typeof mailInventoryInput.parse>;
	result: "OK" | "FORBIDDEN";
}[] = [];
const controls: string[] = [];
const allFlags = { canRead: true, canSend: true, canDownload: true };
const noFlags = { canRead: false, canSend: false, canDownload: false };
const principals: InventoryPrincipal[] = Array.from({ length: 26 }, (_, i) => ({
	userId: `inventory-member-${String(i + 1).padStart(3, "0")}`,
	name:
		i === 0
			? "盘点销售成员"
			: i === 25
				? "第二页停用成员"
				: `盘点成员 ${i + 1}`,
	email: `member${i + 1}@example.test`,
	systemRole: "member",
	disabled: i === 25,
	active: i !== 25,
	assignmentVersion: 3,
	configuredRoles: [{ id: "fixture-mail-sales", name: "邮件销售", version: 2 }],
	configuredDepartments: [
		{
			id: "fixture-sales-department",
			name: "外贸销售部",
			parentId: null,
			version: 1,
		},
	],
	missingRoleIds: i === 25 ? ["fixture-missing-role"] : [],
	missingDepartmentIds: i === 25 ? ["fixture-missing-department"] : [],
	configuredMailGrants: [
		{ resource: "mail", action: "read", scope: "own" },
		{ resource: "mail", action: "send", scope: "own" },
		{ resource: "mail", action: "download", scope: "own" },
	],
}));

function page<T extends { id: string }>(
	items: T[],
	cursor: string | undefined,
	limit: number,
) {
	const rows = items.filter((item) => !cursor || item.id > cursor);
	return {
		items: rows.slice(0, limit),
		nextCursor: rows.length > limit ? (rows[limit - 1]?.id ?? null) : null,
	};
}
function identity(principal: InventoryPrincipal) {
	return {
		userId: principal.userId,
		name: principal.name,
		email: principal.email,
		disabled: principal.disabled,
		active: principal.active,
	};
}
function account(index: number, principal: InventoryPrincipal) {
	return {
		id: `fixture-account-${String(index + 1).padStart(3, "0")}`,
		ownerId: principal.userId,
		provider: index === 1 ? "GMAIL" : "IMAP",
		email:
			index === 25
				? "second-page-mailbox@example.test"
				: `mailbox${index + 1}@example.test`,
		enabled: index !== 25,
		legacyDefault: index === 0,
		version: 4,
	};
}
function detail(
	input: ReturnType<typeof mailInventoryInput.parse>,
): Detail | null {
	if (!input.memberId) return null;
	const principal = principals.find((row) => row.userId === input.memberId);
	if (!principal) throw new TRPCError({ code: "NOT_FOUND" });
	const owner = principals[1];
	if (!owner) throw new Error("Fixture owner missing.");
	const limit = input.detailLimit;
	const accounts = Array.from({ length: 26 }, (_, i) => ({
		...account(i, principal),
		currentCapabilities: inventoryCapabilities(
			principal,
			true,
			principal.active && i !== 25,
			allFlags,
			i !== 1 && i !== 25,
		),
	}));
	const legacyGrants = Array.from({ length: 26 }, (_, i) => ({
		id: `fixture-legacy-grant-${String(i + 1).padStart(3, "0")}`,
		ownerId: owner.userId,
		recipientId: principal.userId,
		...allFlags,
		version: 2,
		owner: identity(owner),
		recipient: identity(principal),
		currentModeActive: true,
		precedence: "LEGACY_FALLBACK_WITHOUT_ACCOUNT_GRANT" as const,
	}));
	const accountGrants = Array.from({ length: 26 }, (_, i) => {
		const flags =
			i === 0
				? noFlags
				: { canRead: true, canSend: i !== 1, canDownload: i === 1 };
		return {
			id: `fixture-account-grant-${String(i + 1).padStart(3, "0")}`,
			account: account(i, owner),
			owner: identity(owner),
			recipient: identity(principal),
			...flags,
			version: 5,
			precedence: "ACCOUNT_OVERRIDES_LEGACY" as const,
			currentCapabilities: inventoryCapabilities(
				principal,
				true,
				owner.active && i !== 25,
				flags,
				i !== 1 && i !== 25,
			),
		};
	});
	const legacyShares = Array.from({ length: 26 }, (_, i) => ({
		id: `fixture-legacy-share-${String(i + 1).padStart(3, "0")}`,
		ownerId: owner.userId,
		recipientId: principal.userId,
		owner: identity(owner),
		recipient: identity(principal),
		effectiveWhenPolicyDisabled: false,
		fallbackScope:
			"LEGACY_COPIES_AND_DEFAULT_WITHOUT_ACCOUNT_OVERRIDE" as const,
		canRead: true as const,
		canSend: false as const,
		canDownload: true as const,
		precedence: "LEGACY_DEFAULT_WITHOUT_ACCOUNT_GRANT" as const,
	}));
	const googleRows = Array.from({ length: 26 }, (_, i) => ({
		id: `fixture-google-identity-${String(i + 1).padStart(3, "0")}`,
		provider: "GMAIL",
		email: principal.email,
		enabled: true,
		recordType: "UNMAPPED_GOOGLE_IDENTITY" as const,
		accountUsability: "IDENTITY_ONLY" as const,
		currentCapabilities: noFlags,
	}));
	const google = page(googleRows, input.googleCursor, limit);
	return {
		memberId: principal.userId,
		member: {
			...principal,
			currentMailActions: inventoryMailActions(principal, true),
		},
		accounts: page(accounts, input.accountCursor, limit),
		legacyGrants: page(legacyGrants, input.legacyGrantCursor, limit),
		accountGrants: page(accountGrants, input.accountGrantCursor, limit),
		legacyShares: page(legacyShares, input.legacyShareCursor, limit),
		legacyMailboxes: {
			items: [
				...(input.googleCursor
					? []
					: [
							{
								id: "fixture-legacy-zoho",
								provider: "ZOHO",
								email: "legacy-zoho@example.test",
								enabled: true,
								recordType: "LEGACY_ZOHO" as const,
								accountUsability: "LEGACY_MAILBOX" as const,
								currentCapabilities: inventoryCapabilities(
									principal,
									true,
									principal.active,
									allFlags,
									true,
								),
							},
						]),
				...google.items,
			],
			nextCursor: google.nextCursor,
		},
	};
}
function inventory(
	input: ReturnType<typeof mailInventoryInput.parse>,
): Inventory {
	const rows = principals.filter(
		(row) => !input.cursor || row.userId > input.cursor,
	);
	return {
		policy,
		members: {
			items: rows.slice(0, input.limit).map((principal) => ({
				...principal,
				currentMailActions: inventoryMailActions(principal, true),
				ownedMailboxCount: 27,
				mailboxAccountRecordCount: 26,
				legacyZohoMailboxCount: 1,
				legacyGoogleIdentityCount: 26,
				receivedLegacyGrantCount: 26,
				receivedAccountGrantCount: 26,
			})),
			nextCursor:
				rows.length > input.limit
					? (rows[input.limit - 1]?.userId ?? null)
					: null,
		},
		detail: detail(input),
		actionScope: "GLOBAL_ELIGIBILITY",
		mappingsApplied: false,
		assignmentsChanged: 0,
		mailboxGrantsChanged: 0,
	};
}

const t = initTRPC.create();
const router = t.router({
	accessHierarchy: t.router({
		mailInventory: t.procedure.input(mailInventoryInput).query(({ input }) => {
			queryCalls.push({ input, result: revoked ? "FORBIDDEN" : "OK" });
			if (revoked)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Mail inventory admin access revoked in memory fixture.",
				});
			return inventory(input);
		}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./mail-inventory.browser.tsx", import.meta.url).pathname.replace(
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
if (!script) throw new Error("Mail inventory fixture browser bundle missing.");
if (Bun.argv.includes("--build-only")) {
	process.stdout.write(
		`${JSON.stringify({ build: "passed", database: "none", providerSending: false, bytes: script.size })}\n`,
	);
	process.exit(0);
}
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/" || url.pathname === "/inventory") {
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			return new Response(
				`<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mail permission inventory memory fixture</title>${stylesheetPath ? '<link rel="stylesheet" href="/style.css">' : ""}<body><div id="root" data-language="${language}"></div><script type="module" src="/bundle.js"></script></body></html>`,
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
		if (url.pathname === "/style.css" && stylesheetPath)
			return new Response(Bun.file(stylesheetPath), {
				headers: { "content-type": "text/css;charset=utf-8" },
			});
		if (url.pathname === "/probe")
			return Response.json({
				revoked,
				queryCalls,
				queryCount: queryCalls.length,
				mutationCount: 0,
				mutationAttempts,
				controls,
				mappingsApplied: false,
				assignmentsChanged: 0,
				mailboxGrantsChanged: 0,
				database: "none",
				providerSending: false,
				filesWritten: [],
			});
		if (
			(url.pathname === "/revoke" || url.pathname === "/restore") &&
			request.method === "POST"
		) {
			revoked = url.pathname === "/revoke";
			controls.push(url.pathname.slice(1));
			return Response.json({
				revoked,
				database: "none",
				providerSending: false,
			});
		}
		if (url.pathname.startsWith("/api/trpc")) {
			if (request.method === "POST") mutationAttempts++;
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		}
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 100);
			return Response.json({
				cleaned: true,
				filesWritten: [],
				database: "none",
				providerSending: false,
			});
		}
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false, filesWritten: [] })}\n`,
);
