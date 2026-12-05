export {};

const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-selection.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Fixture bundle missing");
const styles = Bun.file(
	new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
);
if (!(await styles.exists())) throw new Error("Shared stylesheet missing");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	fetch(request) {
		const path = new URL(request.url).pathname;
		if (path === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (path === "/styles.css")
			return new Response(styles, { headers: { "content-type": "text/css" } });
		if (path === "/")
			return new Response(
				'<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><title>Isolated table selection</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
				{
					headers: { "content-type": "text/html", "cache-control": "no-store" },
				},
			);
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none" })}\n`,
);
