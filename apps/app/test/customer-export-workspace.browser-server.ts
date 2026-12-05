export {};

const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-export-workspace.browser.tsx",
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
const submissions: unknown[] = [];
const previews: unknown[] = [];
const jobs: {
	id: string;
	name: string;
	status: "QUEUED";
	total: number;
	attempts: number;
	failureCode: null;
	createdAt: string;
	updatedAt: string;
	completedAt: null;
}[] = [];
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		const path = url.pathname;
		if (path === "/state")
			return Response.json({ submissions, previews, jobs });
		if (path.startsWith("/api/trpc/")) {
			const names = path.slice("/api/trpc/".length).split(",");
			const inputs = JSON.parse(
				request.method === "POST"
					? await request.text()
					: (url.searchParams.get("input") ?? "{}"),
			);
			const results = await Promise.all(
				names.map(async (name, index) => {
					const input = inputs[index]?.json ?? inputs[index] ?? {};
					let data: unknown;
					switch (name) {
						case "access.me":
							data = {
								userId: "fixture-workspace-export",
								enabled: true,
								grants: [
									{ resource: "company", action: "read", scope: "own" },
									{ resource: "company", action: "export", scope: "own" },
								],
							};
							break;
						case "users.list":
							data = [
								{ id: "alice", name: "Alice" },
								{ id: "bob", name: "Bob" },
							];
							break;
						case "companies.segments":
							data = [];
							break;
						case "customerSettings.groupOptions":
							data = [{ id: "group-one", name: "测试分组" }];
							break;
						case "customerSettings.stageOptions":
							data = [{ id: "stage-one", name: "测试阶段" }];
							break;
						case "customerSettings.businessTypeOptions":
							data = [{ id: "business-one", name: "Fixture business type" }];
							break;
						case "customerSettings.sourceOptions":
							data = {
								configured: true,
								rows: [{ id: "source-one", name: "测试来源" }],
							};
							break;
						case "customerSettings.tagOptions":
							data = [{ id: "tag-one", name: "测试标签", scope: "COMPANY" }];
							break;
						case "customerExportJobs.capabilities":
							data = { storageConfigured: true, processingEnabled: true };
							break;
						case "customerExportJobs.previewFiltered":
							previews.push(input);
							data = {
								count: input.filters?.q === "missing" ? 0 : 3,
								maximum: 100000,
							};
							break;
						case "customerExportJobs.history":
							data = { rows: jobs, total: jobs.length };
							break;
						case "customerExportJobs.startFiltered":
							submissions.push(input);
							await new Promise((resolve) => setTimeout(resolve, 1500));
							if (submissions.length === 1)
								return {
									error: {
										message: "隔离网络错误，请重试",
										code: -32603,
										data: {
											code: "INTERNAL_SERVER_ERROR",
											httpStatus: 500,
											path: name,
										},
									},
								};
							data = {
								id: "fixture-job",
								name: input.name,
								total: input.expectedCount,
								status: "QUEUED",
								attempts: 0,
								failureCode: null,
								createdAt: new Date().toISOString(),
								updatedAt: new Date().toISOString(),
								completedAt: null,
							};
							jobs.push({
								id: "fixture-job",
								name: input.name,
								total: input.expectedCount,
								status: "QUEUED",
								attempts: 0,
								failureCode: null,
								createdAt: new Date().toISOString(),
								updatedAt: new Date().toISOString(),
								completedAt: null,
							});
							break;
						default:
							return {
								error: {
									message: "Unsupported fixture procedure",
									code: -32601,
									data: { code: "NOT_FOUND", httpStatus: 404, path: name },
								},
							};
					}
					return { result: { data } };
				}),
			);
			return Response.json(
				url.searchParams.has("batch") ? results : results[0],
			);
		}
		if (path === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (path === "/styles.css")
			return new Response(styles, { headers: { "content-type": "text/css" } });
		if (path === "/")
			return new Response(
				'<!doctype html><html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Isolated customer export workspace</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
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
