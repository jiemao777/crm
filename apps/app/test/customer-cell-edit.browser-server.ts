const build = await Bun.build({
	entrypoints: [`${import.meta.dir}/customer-cell-edit.browser.tsx`],
	target: "browser",
	define: {
		"process.env.NODE_ENV": JSON.stringify("production"),
		"process.env": "{}",
	},
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const script = build.outputs.find((output) => output.path.endsWith(".js"));
const componentStyles = (
	await Promise.all(
		build.outputs
			.filter((output) => output.path.endsWith(".css"))
			.map((output) => output.text()),
	)
).join("\n");
const qaBuild = JSON.parse(
	await Bun.file(
		new URL(
			"../../../.scratch/customer-nonempty-20261019/profile.json",
			import.meta.url,
		),
	).text(),
).buildDirectory;
const styles = await Promise.all(
	[
		...new Bun.Glob("static/chunks/*.css").scanSync({
			cwd: `${import.meta.dir}/../${qaBuild}`,
		}),
	].map((path) => Bun.file(`${import.meta.dir}/../${qaBuild}/${path}`).text()),
);
if (!script || !styles.length)
	throw new Error("Missing fixture bundle or QA stylesheet");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 4397,
	fetch(request) {
		const pathname = new URL(request.url).pathname;
		if (pathname === "/fixture.js")
			return new Response(script, {
				headers: { "Content-Type": "application/javascript; charset=utf-8" },
			});
		if (pathname === "/fixture.css")
			return new Response([...styles, componentStyles].join("\n"), {
				headers: { "Content-Type": "text/css" },
			});
		return new Response(
			'<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>',
			{ headers: { "Content-Type": "text/html; charset=utf-8" } },
		);
	},
});
process.stdout.write(
	JSON.stringify({ url: server.url.toString(), database: "none" }),
);
