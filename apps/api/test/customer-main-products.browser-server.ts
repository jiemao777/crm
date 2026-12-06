import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";
import { AccessService } from "../src/access/access.service";
import { companyUpdateArgs } from "../src/companies/companies.contracts";
import { CompaniesService } from "../src/companies/companies.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned disposable database required");
const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");
const log: Prisma.LogDefinition[] = [];
const client = new PrismaClient({
	adapter: new PrismaPg({ connectionString: address.toString() }),
	log,
});
if (
	(await client.organization.count()) ||
	(await client.user.count()) ||
	(await client.company.count())
)
	throw Error("Fixture database must be empty");
const columns = await client.$queryRaw<
	Array<{ present: boolean }>
>`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='company' AND column_name='mainProductCategoryIds') AS present`;
if (!columns[0]?.present)
	await client.$executeRawUnsafe(
		await readFile(
			new URL(
				"../../../packages/db/prisma/migrations/20261012130000_customer_main_product_categories/migration.sql",
				import.meta.url,
			),
			"utf8",
		),
	);
await client.organization.create({
	data: {
		id: WORKSPACE_ID,
		name: "Isolated fixture",
		slug: "isolated-fixture",
		createdAt: new Date(),
	},
});
await client.user.create({
	data: {
		id: "fixture-actor",
		name: "Fixture",
		email: "fixture@example.invalid",
	},
});
await client.member.create({
	data: {
		id: "fixture-member",
		userId: "fixture-actor",
		organizationId: WORKSPACE_ID,
		role: "member",
		createdAt: new Date(),
	},
});
await client.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
await client.accessRole.create({
	data: {
		id: "fixture-role",
		name: "Fixture role",
		grants: ["read", "update"].map((action) => ({
			resource: "company",
			action,
			scope: "all",
		})),
	},
});
await client.accessMember.create({
	data: { userId: "fixture-actor", roleIds: ["fixture-role"] },
});
await client.company.create({
	data: {
		id: "fixture-company",
		name: "Fixture company",
		ownerId: "fixture-actor",
		mainProductCategoryIds: ["32", "2/190001524"],
		productInterest: "independent free text",
	},
});
const companies = new CompaniesService(
	client,
	{
		companyCreated: async () => {
			throw Error("Unexpected agent call");
		},
	} as never,
	{ isQueued: async () => false } as never,
	{ backfill: async () => {} } as never,
	null as never,
	null as never,
);
const access = new AccessService(client);
let attempts = 0;
let successes = 0;
const t = initTRPC.create();
const p = t.procedure.use(async ({ next }) => {
	const result = await next();
	if (!result.ok && result.error.cause instanceof ForbiddenException)
		throw new TRPCError({ code: "FORBIDDEN", message: "权限已撤销" });
	return result;
});
const router = t.router({
	access: t.router({
		me: p.query(() => access.effective("fixture-actor")),
		recordPermissions: p
			.input(z.object({ resource: z.literal("company"), recordId: z.string() }))
			.query(({ input }) =>
				access.recordPermissions(
					"fixture-actor",
					input.resource,
					input.recordId,
				),
			),
	}),
	companies: t.router({
		mainProductCatalog: p.query(() =>
			companies.mainProductCatalog("fixture-actor"),
		),
		byId: p
			.input(z.object({ id: z.literal("fixture-company") }))
			.query(async ({ input }) => {
				if (
					!(
						await access.recordPermissions("fixture-actor", "company", input.id)
					).read
				)
					throw new ForbiddenException();
				return companies.byId(input.id, "fixture-actor");
			}),
		update: p.input(companyUpdateArgs).mutation(async ({ input }) => {
			if (input.id !== "fixture-company")
				throw Error("Fixture record required");
			attempts++;
			await Bun.sleep(750);
			const result = await companies.update(
				input.id,
				input.data,
				"fixture-actor",
			);
			successes++;
			return result;
		}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"../../app/test/customer-main-products-field.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw Error("Missing fixture bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 4359,
	async fetch(request) {
		const path = new URL(request.url).pathname;
		if (path.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (path === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "text/javascript" },
			});
		if (path === "/styles.css")
			return new Response(
				Bun.file(
					new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
				),
				{ headers: { "content-type": "text/css" } },
			);
		if (path === "/probe")
			return Response.json({
				attempts,
				successes,
				company: await client.company.findUniqueOrThrow({
					where: { id: "fixture-company" },
					select: { mainProductCategoryIds: true, productInterest: true },
				}),
				history: await client.customerHistoryEvent.findMany({
					where: { companyId: "fixture-company" },
					select: { changes: true },
				}),
			});
		if (
			request.method === "POST" &&
			["/fixture/revoke-update", "/fixture/revoke-read"].includes(path)
		) {
			await client.accessRole.update({
				where: { id: "fixture-role" },
				data: {
					grants: path.endsWith("update")
						? [{ resource: "company", action: "read", scope: "all" }]
						: [],
				},
			});
			return Response.json({ revoked: true });
		}
		if (path === "/shutdown" && request.method === "POST") {
			setTimeout(async () => {
				await client.$disconnect();
				server.stop(true);
				process.exit(0);
			}, 100);
			return Response.json({ stopped: true });
		}
		return new Response(
			'<!doctype html><html lang="zh"><meta charset="utf-8"><title>客户详情隔离验收</title><link rel="stylesheet" href="/styles.css"><div id="root"></div><script src="/bundle.js"></script></html>',
			{ headers: { "content-type": "text/html; charset=utf-8" } },
		);
	},
});
process.stdout.write(
	`${JSON.stringify({
		url: server.url.toString(),
		disposableDatabase: true,
		productionAuthenticationVerified: false,
	})}\n`,
);
