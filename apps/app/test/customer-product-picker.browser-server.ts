const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-product-picker.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Missing cascader fixture bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 4358,
	fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/styles.css")
			return new Response(
				Bun.file(
					new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
				),
				{ headers: { "content-type": "text/css" } },
			);
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "text/javascript" },
			});
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 100);
			return Response.json({ stopped: true });
		}
		return new Response(
			'<!doctype html><html lang="zh"><head><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>主营产品选择隔离验收</title></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>',
			{ headers: { "content-type": "text/html; charset=utf-8" } },
		);
	},
});
process.stdout.write(
	`Product picker fixture http://127.0.0.1:${server.port}\n`,
);

export {};
