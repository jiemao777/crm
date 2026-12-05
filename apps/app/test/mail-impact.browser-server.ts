import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
	accessMailImpactInput,
	accessPolicyInput,
	accessPreviewInput,
} from "../../api/src/access/access.contracts";
import { mailImpactMember } from "../../api/src/access/mail-impact.logic";
import {
	type InventoryPrincipal,
	inventoryCapabilities,
} from "../../api/src/access-hierarchy/mail-inventory.logic";
import type { RouterOutputs } from "../lib/trpc/types";

type Preview = RouterOutputs["access"]["preview"];
type Impact = RouterOutputs["access"]["mailImpact"];
type ImpactAccount = Impact["accounts"]["items"][number];

const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing stylesheet file after --stylesheet.");

let fingerprintRevision = 1;
let previewError = false;
let detailError = false;
let delay = 200;
let mutationAttempts = 0;
const queryCalls: { path: string; input: unknown; result: string }[] = [];
const controls: string[] = [];
const fingerprint = () => fingerprintRevision.toString(16).padStart(64, "0");

const principals: InventoryPrincipal[] = Array.from(
	{ length: 26 },
	(_, index): InventoryPrincipal => ({
		userId: `impact-member-${String(index + 1).padStart(3, "0")}`,
		name:
			index === 0
				? "销售成员 Alex"
				: index === 25
					? "第二页停用成员"
					: `预览成员 ${index + 1}`,
		email: `member${index + 1}@example.test`,
		systemRole: index === 24 ? "admin" : "member",
		disabled: index === 25,
		active: index !== 25,
		assignmentVersion: 1,
		configuredRoles: [
			{ id: "impact-role-sales", name: "邮件销售", version: 1 },
		],
		configuredDepartments: [],
		missingRoleIds: [],
		missingDepartmentIds: [],
		configuredMailGrants: [
			{ resource: "mail", action: "read", scope: "own" },
			{ resource: "mail", action: "send", scope: "own" },
			...(index === 0
				? []
				: [
						{
							resource: "mail" as const,
							action: "download" as const,
							scope: "own" as const,
						},
					]),
		],
	}),
);
const members = principals.map(mailImpactMember);
const full = { canRead: true, canSend: true, canDownload: true };
const empty = { canRead: false, canSend: false, canDownload: false };

function page<T>(
	items: T[],
	cursor: string | undefined,
	limit: number,
	id: (item: T) => string,
) {
	const offset = cursor ? items.findIndex((item) => id(item) === cursor) : -1;
	if (cursor && offset < 0)
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "Invalid mail impact cursor.",
		});
	const after = items.slice(offset + 1);
	const rows = after.slice(0, limit);
	const last = rows.at(-1);
	return {
		items: rows,
		nextCursor: last && after.length > rows.length ? id(last) : null,
	};
}

function preview(input: ReturnType<typeof accessPreviewInput.parse>): Preview {
	return {
		fingerprint: fingerprint(),
		version: fingerprintRevision,
		enabled: false,
		rows: members
			.filter((member) => member.active)
			.map((member) => ({
				userId: member.userId,
				name: member.name,
				companies: 3,
				contacts: 5,
				roles: ["邮件销售"],
				missingRole: false,
				mailActions: member.mailActions,
			})),
		totalCompanies: 12,
		totalContacts: 24,
		mailImpact: {
			currentEnabled: false,
			targetEnabled: true,
			totalMembers: members.length,
			activeMembers: members.filter((member) => member.active).length,
			disabledMembers: 1,
			changedActionMemberCount: members.filter(
				(member) => member.mailActions.changedActions.length,
			).length,
			mailboxAccountRecordCount: 26,
			legacyZohoMailboxCount: 2,
			legacyGoogleIdentityCount: 3,
			legacyShareRecordCount: 2,
			legacyGrantRecordCount: 1,
			accountGrantRecordCount: 26,
			actionScope: "GLOBAL_ELIGIBILITY",
			accountCoverage: "MAILBOX_ACCOUNT_RECORDS_ONLY",
			historicalMessagesCompared: false,
			mappingsApplied: false,
			assignmentsChanged: 0,
			mailboxGrantsChanged: 0,
			members: page(
				members,
				input?.cursor,
				input?.limit ?? 25,
				(member) => member.userId,
			),
		},
	};
}

function account(principal: InventoryPrincipal, index: number): ImpactAccount {
	const owner = principals[index < 2 ? 0 : index === 25 ? 25 : 1];
	if (!owner) throw new Error("Fixture owner missing.");
	const own = owner.userId === principal.userId;
	const closed = !own && index === 2;
	const legacy = !own && index === 3;
	const sharedOnly = !own && index === 5;
	const grant = !own && !legacy && !sharedOnly;
	const compatibilityFlags = own
		? full
		: closed
			? empty
			: legacy || sharedOnly
				? { canRead: true, canSend: false, canDownload: true }
				: index === 4
					? { canRead: true, canSend: false, canDownload: true }
					: full;
	const granularFlags = legacy
		? { canRead: true, canSend: true, canDownload: false }
		: sharedOnly
			? empty
			: compatibilityFlags;
	const compatibilityCapabilities = inventoryCapabilities(
		principal,
		false,
		owner.active,
		compatibilityFlags,
		index !== 1 && index !== 25,
	);
	const granularCapabilities = inventoryCapabilities(
		principal,
		true,
		owner.active,
		granularFlags,
		index !== 1 && index !== 25,
	);
	return {
		id: `impact-account-${String(index + 1).padStart(3, "0")}`,
		ownerId: owner.userId,
		ownerName: owner.name,
		provider: index === 1 ? "GMAIL" : "IMAP",
		email:
			index === 25
				? "second-page-mailbox@example.test"
				: index === 2
					? "explicit-closed-grant@example.test"
					: index === 3
						? "legacy-default@example.test"
						: `mailbox${index + 1}@example.test`,
		enabled: index !== 25,
		legacyDefault: index === 0 || index === 3 || index === 5,
		version: 1,
		compatibilityCapabilities,
		granularCapabilities,
		compatibilitySource: own ? "OWN" : grant ? "ACCOUNT_GRANT" : "LEGACY_SHARE",
		granularSource: own
			? "OWN"
			: grant
				? "ACCOUNT_GRANT"
				: legacy
					? "LEGACY_GRANT"
					: "NONE",
		precedence: own
			? "OWNER"
			: grant
				? "ACCOUNT_OVERRIDES_LEGACY"
				: "LEGACY_DEFAULT_FALLBACK",
		changedActions: (["read", "send", "download"] as const).filter((action) => {
			const key =
				action === "read"
					? "canRead"
					: action === "send"
						? "canSend"
						: "canDownload";
			return compatibilityCapabilities[key] !== granularCapabilities[key];
		}),
	};
}

function impact(input: ReturnType<typeof accessMailImpactInput.parse>): Impact {
	const principal = principals.find((member) => member.userId === input.userId);
	if (!principal) throw new TRPCError({ code: "NOT_FOUND" });
	const accounts = Array.from({ length: 26 }, (_, index) =>
		account(principal, index),
	);
	return {
		fingerprint: fingerprint(),
		currentEnabled: false,
		targetEnabled: true,
		member: mailImpactMember(principal),
		accounts: page(accounts, input.cursor, input.limit, (row) => row.id),
		legacyZohoMailboxCount: principal.userId === principals[0]?.userId ? 2 : 0,
		legacyGoogleIdentityCount:
			principal.userId === principals[0]?.userId ? 3 : 0,
		actionScope: "GLOBAL_ELIGIBILITY",
		accountCoverage: "MAILBOX_ACCOUNT_RECORDS_ONLY",
		historicalMessagesCompared: false,
		mappingsApplied: false,
	};
}

const t = initTRPC.create();
const router = t.router({
	access: t.router({
		preview: t.procedure.input(accessPreviewInput).query(async ({ input }) => {
			await Bun.sleep(delay);
			queryCalls.push({
				path: "access.preview",
				input,
				result: previewError ? "FORBIDDEN" : "OK",
			});
			if (previewError)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Preview admin access revoked in memory fixture.",
				});
			return preview(input);
		}),
		mailImpact: t.procedure
			.input(accessMailImpactInput)
			.query(async ({ input }) => {
				await Bun.sleep(delay);
				const result = detailError
					? "FORBIDDEN"
					: input.fingerprint !== fingerprint()
						? "CONFLICT"
						: "OK";
				queryCalls.push({ path: "access.mailImpact", input, result });
				if (result !== "OK")
					throw new TRPCError({
						code: result,
						message:
							result === "CONFLICT"
								? "Mail impact preview expired. Refresh the preview."
								: "Mail impact admin access revoked in memory fixture.",
					});
				return impact(input);
			}),
		setEnabled: t.procedure.input(accessPolicyInput).mutation(() => {
			mutationAttempts++;
			throw new TRPCError({
				code: "FORBIDDEN",
				message: "Policy mutation is blocked in this read-only memory fixture.",
			});
		}),
	}),
});

const build = await Bun.build({
	entrypoints: [
		new URL("./mail-impact.browser.tsx", import.meta.url).pathname.replace(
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
if (!script) throw new Error("Mail impact fixture browser bundle missing.");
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
		if (url.pathname === "/" || url.pathname === "/impact") {
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			return new Response(
				`<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mail migration preview memory fixture</title>${stylesheetPath ? '<link rel="stylesheet" href="/style.css">' : ""}<body><div id="root" data-language="${language}"></div><script type="module" src="/bundle.js"></script></body></html>`,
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
				fingerprint: fingerprint(),
				previewError,
				detailError,
				delay,
				queryCalls,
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
			[
				"/preview-error",
				"/detail-error",
				"/change-fingerprint",
				"/slow-refresh",
				"/restore",
			].includes(url.pathname) &&
			request.method === "POST"
		) {
			controls.push(url.pathname);
			if (url.pathname === "/preview-error") previewError = true;
			if (url.pathname === "/detail-error") detailError = true;
			if (url.pathname === "/change-fingerprint") fingerprintRevision++;
			if (url.pathname === "/slow-refresh") delay = 1500;
			if (url.pathname === "/restore") {
				previewError = false;
				detailError = false;
				delay = 200;
			}
			return Response.json({
				control: url.pathname,
				database: "none",
				providerSending: false,
			});
		}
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
