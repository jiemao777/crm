export {};

const invalidReceipt = process.argv.includes("--invalid-receipt");
const delay = process.argv.includes("--long-upload") ? 60000 : 10000;
const receipts = new Map<string, Record<string, unknown>>();

const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-document-upload.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Missing bundle");
const styles = Bun.file(
	new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
);
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const path = new URL(request.url).pathname;
		if (path === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (path === "/styles.css")
			return new Response(styles, { headers: { "content-type": "text/css" } });
		if (path.includes("/upload-receipt/")) {
			const key = path.split("/upload-receipt/")[1]?.split("/")[0] ?? "";
			if (path.endsWith("/stop") && !receipts.has(key))
				receipts.set(key, { status: "STOPPED", receipt: null });
			return Response.json(
				receipts.get(key) ?? { status: "UNCONFIRMED", receipt: null },
			);
		}
		if (
			path.startsWith("/api/customer-documents/") &&
			request.method === "POST"
		) {
			const form = await request.formData();
			const files = form.getAll("file");
			await new Promise((resolve) => setTimeout(resolve, delay));
			const key = request.headers.get("x-customer-upload-request") ?? "";
			if (receipts.get(key)?.status === "STOPPED")
				return Response.json({ message: "stopped" }, { status: 409 });
			const documents = files.map((file, index) => ({
				id: `fixture-${index}`,
				name: file instanceof File ? file.name.split("/").at(-1) : "",
				version: 1,
				...(path.endsWith("/folder")
					? { relativePath: file instanceof File ? file.name : "" }
					: {}),
			}));
			receipts.set(key, {
				status: "COMMITTED",
				receipt: {
					kind: path.endsWith("/folder") ? "FOLDER" : "FILE",
					documents,
				},
			});
			if (path.endsWith("/folder"))
				return Response.json({
					documents: files.map((file, index) => ({
						id: `fixture-${index}`,
						name: file instanceof File ? file.name.split("/").at(-1) : "",
						version: 1,
						relativePath: file instanceof File ? file.name : "",
					})),
				});
			return Response.json({
				id: invalidReceipt ? "" : "fixture",
				name: files[0] instanceof File ? files[0].name : "",
				version: 1,
			});
		}
		if (path === "/")
			return new Response(
				'<!doctype html><html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Isolated document upload</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
				{ headers: { "content-type": "text/html" } },
			);
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none" })}\n`,
);
