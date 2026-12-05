import { customerMatchingCatalog } from "../../api/src/companies/customer-matching.catalog";
import { customerMatchingSaveInput } from "../../api/src/companies/customer-matching.contracts";

const settingsMode = process.argv.includes("--settings");
const settingsShellMode = process.argv.includes("--customer-settings");
const rows = ["COUNTRY", "CUSTOMER_TYPE", "PRODUCT", "COMPANY_SIZE"].map(
	(section) => ({ section, values: [] as string[], version: 0 }),
);
const calls: unknown[] = [];
const requests: { procedure: string; read: boolean; manage: boolean }[] = [];
let read = true;
let manage = true;
const result = (data: unknown) => ({ result: { data } });
const failure = (message: string, code: string, httpStatus: number) => ({
	error: {
		message,
		code: httpStatus === 409 ? -32009 : -32003,
		data: { code, httpStatus },
	},
});

const build = await Bun.build({
	entrypoints: [
		new URL(
			settingsShellMode
				? "./customer-settings-tabs.browser.tsx"
				: settingsMode
					? "./customer-matching-settings.browser.tsx"
					: "./customer-matching-tree.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Missing matching fixture bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 4256,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/styles.css")
			return new Response(
				Bun.file(
					new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
				),
				{ headers: { "content-type": "text/css" } },
			);
		if (url.pathname === "/fixture/state")
			return Response.json({ rows, calls, requests, read, manage });
		if (url.pathname.startsWith("/fixture/") && request.method === "POST") {
			if (url.pathname === "/fixture/concurrent") {
				rows[0]!.values = ["DE"];
				rows[0]!.version += 1;
			} else if (url.pathname === "/fixture/revoke-manage") manage = false;
			else if (url.pathname === "/fixture/revoke-read") read = false;
			else
				return Response.json(
					{ message: "Unknown fixture action" },
					{ status: 404 },
				);
			return Response.json({ changed: true });
		}
		if (url.pathname.startsWith("/api/trpc/")) {
			const inputs =
				request.method === "POST"
					? await request.json()
					: JSON.parse(url.searchParams.get("input") ?? "{}");
			return Response.json(
				url.pathname
					.slice("/api/trpc/".length)
					.split(",")
					.map((procedure, index) => {
						requests.push({ procedure, read, manage });
						if (procedure === "access.me")
							return result({
								enabled: true,
								systemRole: "member",
								userId: "fixture",
								grants: [
									...(settingsShellMode
										? [{ resource: "company", action: "read", scope: "all" }]
										: []),
									...(read
										? [{ resource: "settings", action: "read", scope: "all" }]
										: []),
									...(manage
										? [{ resource: "settings", action: "manage", scope: "all" }]
										: []),
								],
							});
						if (settingsShellMode && procedure === "customerSettings.tags")
							return result({ rows: [], total: 0 });
						if (!read) return failure("读取权限已撤销", "FORBIDDEN", 403);
						if (settingsShellMode && procedure === "customerSettings.groups")
							return result([]);
						if (procedure === "customerMatching.settings") return result(rows);
						if (procedure === "customerMatching.catalog")
							return result(customerMatchingCatalog());
						if (procedure === "customerMatching.save") {
							if (!manage) return failure("管理权限已撤销", "FORBIDDEN", 403);
							const parsed = customerMatchingSaveInput.safeParse(inputs[index]);
							if (!parsed.success)
								return failure("输入无效", "BAD_REQUEST", 400);
							const row = rows.find(
								(entry) => entry.section === parsed.data.section,
							)!;
							if (row.version !== parsed.data.version)
								return failure("匹配度设置已变化，请重新加载", "CONFLICT", 409);
							const values = [...parsed.data.values].sort();
							if (
								row.version > 0 &&
								JSON.stringify([...row.values].sort()) ===
									JSON.stringify(values)
							)
								return result(row);
							calls.push(parsed.data);
							row.values = values;
							row.version += 1;
							return result(row);
						}
						return failure("Unknown fixture procedure", "NOT_FOUND", 404);
					}),
			);
		}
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
			'<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/styles.css"><title>客户匹配树隔离验收</title></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>',
			{ headers: { "content-type": "text/html; charset=utf-8" } },
		);
	},
});
process.stdout.write(`Matching fixture http://127.0.0.1:${server.port}\n`);

export {};
