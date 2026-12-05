import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import type { z } from "zod";
import {
	customerCapacityLimitSaveInput,
	customerCapacityListInput,
	customerCapacitySettingsSaveInput,
} from "../../api/src/companies/customer-capacity.contracts";
import { customerPoolConfigListInput } from "../../api/src/companies/customer-pool.contracts";

const t = initTRPC.create();
let role = "admin";
let settings: z.infer<typeof customerCapacitySettingsSaveInput> | null = null;
const limits = new Map<string, { quantity: number | null; version: number }>();
const calls: { kind: string; input: unknown }[] = [];
const members = Array.from({ length: 25 }, (_, index) => ({
	id: `capacity-member-${index + 1}`,
	name: `测试成员${String(index + 1).padStart(2, "0")}`,
}));
function read() {
	if (role === "none")
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "隔离验收：读取权限已撤销",
		});
}
function manage() {
	read();
	if (role !== "admin")
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "隔离验收：管理权限已撤销",
		});
}
const router = t.router({
	access: t.router({
		me: t.procedure.query(() => ({
			enabled: true,
			systemRole: "member",
			userId: "capacity-fixture",
			grants: [
				...(role !== "none"
					? [{ resource: "settings", action: "read", scope: "all" }]
					: []),
				...(role === "admin"
					? [{ resource: "settings", action: "manage", scope: "all" }]
					: []),
			],
		})),
	}),
	customerSettings: t.router({
		capacitySettings: t.procedure.query(() => {
			read();
			return settings
				? {
						...settings,
						fallbackMember:
							members.find(
								(member) => member.id === settings?.fallbackUserId,
							) ?? null,
					}
				: null;
		}),
		saveCapacitySettings: t.procedure
			.input(customerCapacitySettingsSaveInput)
			.mutation(async ({ input }) => {
				manage();
				calls.push({ kind: "settings", input });
				await Bun.sleep(2000);
				manage();
				if ((settings?.version ?? null) !== input.version)
					throw new TRPCError({
						code: "CONFLICT",
						message: "隔离验收：配置版本已变化，请重新加载",
					});
				settings = { ...input, version: (input.version ?? 0) + 1 };
				return settings;
			}),
		capacityLimits: t.procedure
			.input(customerCapacityListInput)
			.query(({ input }) => {
				read();
				const matching = members.filter((member) =>
					member.name.includes(input.q),
				);
				return {
					rows: matching
						.slice(
							(input.page - 1) * input.pageSize,
							input.page * input.pageSize,
						)
						.map((member, index) => ({
							userId: member.id,
							name: member.name,
							departments: ["测试销售部"],
							used: String(index + 2),
							quantity: limits.get(member.id)?.quantity ?? null,
							version: limits.get(member.id)?.version ?? null,
						})),
					total: matching.length,
				};
			}),
		saveCapacityLimits: t.procedure
			.input(customerCapacityLimitSaveInput)
			.mutation(async ({ input }) => {
				manage();
				calls.push({ kind: "limits", input });
				await Bun.sleep(2000);
				manage();
				if (
					input.members.some(
						(member) =>
							(limits.get(member.userId)?.version ?? null) !== member.version,
					)
				)
					throw new TRPCError({
						code: "CONFLICT",
						message: "隔离验收：成员上限已更新",
					});
				for (const member of input.members)
					limits.set(member.userId, {
						quantity: input.quantity,
						version: (member.version ?? 0) + 1,
					});
				return {
					members: input.members.map((member) => ({
						userId: member.userId,
						...limits.get(member.userId)!,
					})),
				};
			}),
		poolMembers: t.procedure
			.input(customerPoolConfigListInput)
			.query(({ input }) => {
				read();
				const matching = members.filter((member) =>
					member.name.includes(input.q),
				);
				return {
					rows: matching.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: matching.length,
				};
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-capacity.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Missing capacity browser bundle");
const styles = Bun.file(
	new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
);
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css")
			return new Response(styles, { headers: { "content-type": "text/css" } });
		if (url.pathname === "/probe")
			return Response.json({
				role,
				settings,
				limits: [...limits],
				calls,
				database: "none",
			});
		if (url.pathname === "/fixture/role" && request.method === "POST") {
			const value = (await request.json()) as { role: string };
			if (!["admin", "reader", "none"].includes(value.role))
				return new Response("Invalid isolated role", { status: 400 });
			role = value.role;
			return Response.json({ role });
		}
		if (url.pathname === "/fixture/conflict" && request.method === "POST") {
			if (settings)
				settings = { ...settings, version: (settings.version ?? 0) + 1 };
			for (const member of members)
				limits.set(member.id, {
					quantity: limits.get(member.id)?.quantity ?? null,
					version: (limits.get(member.id)?.version ?? 0) + 1,
				});
			return Response.json({ database: "none" });
		}
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		return new Response(
			'<!doctype html><html lang="zh"><meta charset="utf-8"><title>隔离客户上限验收</title><link rel="stylesheet" href="/styles.css"><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
			{ headers: { "content-type": "text/html" } },
		);
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false })}\n`,
);
