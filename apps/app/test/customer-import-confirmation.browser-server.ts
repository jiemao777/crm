import { CustomerDuplicateRejectedError } from "@crm/db/customer-duplicate-check";
import { customerDuplicateRejection } from "@crm/db/customer-duplicate-policy";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { customerImportRunInput } from "../../api/src/companies/customer-import.contracts";
import { CustomerImportDuplicateConflict } from "../../api/src/companies/customer-import-duplicate-conflict";
import { formatTrpcError } from "../../api/src/trpc/error-formatter";

let imported = 0;
let canceled = false;
const calls: unknown[] = [];
const t = initTRPC.create({ errorFormatter: formatTrpcError });
const snapshot = () => ({
	id: "fixture-job",
	status: canceled ? "CANCELED" : imported === 2 ? "COMPLETED" : "RUNNING",
	createdAt: new Date().toISOString(),
	rows: [1, 2].map((index) => ({
		id: `fixture-row-${index}`,
		recordNumber: index + 1,
		status: index <= imported ? "IMPORTED" : "PENDING",
		errors: [],
		data: { name: `Fixture ${index}` },
	})),
});
const router = t.router({
	customerImport: t.router({
		history: t.procedure.query(() => ({
			rows: [{ ...snapshot(), _count: { rows: 2 } }],
			total: 1,
		})),
		job: t.procedure.query(snapshot),
		cancel: t.procedure.mutation(() => {
			canceled = true;
			return { canceled: true };
		}),
		run: t.procedure.input(customerImportRunInput).mutation(({ input }) => {
			calls.push(input);
			if (canceled)
				throw new TRPCError({ code: "CONFLICT", message: "Canceled" });
			const rowId = `fixture-row-${imported + 1}`;
			const confirmation = {
				version: imported + 1,
				fingerprint: String(imported + 1).repeat(64),
			};
			if (
				input.duplicateConfirmation?.rowId !== rowId ||
				JSON.stringify(input.duplicateConfirmation.confirmation) !==
					JSON.stringify(confirmation)
			) {
				const rejection = new CustomerDuplicateRejectedError(
					customerDuplicateRejection.parse({
						status: "CONFIRMATION_REQUIRED",
						blocked: [],
						warnings: ["name"],
						confirmation,
					}),
				);
				throw new TRPCError({
					code: "CONFLICT",
					cause: new CustomerImportDuplicateConflict(rejection, rowId),
				});
			}
			imported++;
			return {
				jobId: "fixture-job",
				status: imported === 2 ? "COMPLETED" : "RUNNING",
				pending: 2 - imported,
				imported,
				failed: 0,
				eventsPending: 0,
			};
		}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-import-confirmation.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((file) => file.path.endsWith(".js"));
if (!bundle) throw Error("Missing browser bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css")
			return new Response(
				Bun.file(
					new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
				),
				{ headers: { "content-type": "text/css" } },
			);
		if (url.pathname === "/")
			return new Response(
				`<!doctype html><html><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Import confirmation fixture</title><body><div id="root" data-language="${url.searchParams.get("language") === "en" ? "en" : "zh"}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{ headers: { "content-type": "text/html" } },
			);
		if (url.pathname === "/evidence")
			return Response.json({ imported, canceled, calls, database: "none" });
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none" })}\n`,
);
