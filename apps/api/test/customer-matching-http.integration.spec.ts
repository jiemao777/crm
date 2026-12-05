import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { auth } from "@crm/auth";
import { db, type Prisma, PrismaClient } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { INestApplication } from "@nestjs/common";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { z } from "zod";
import { AccessService } from "../src/access/access.service";
import { currentAccess } from "../src/access/access-context";
import { CustomerMatchingRouter } from "../src/companies/customer-matching.router";
import { CustomerMatchingService } from "../src/companies/customer-matching.service";
import { DATABASE } from "../src/database/database.constants";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");

let cleanWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	cleanWorkspace = await createOwnedCustomerWorkspace();
});
afterAll(async () => {
	await cleanWorkspace?.();
});

test("matching routes use real login cookies, settings grants and fresh session state", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();

	const identifier = randomUUID().replaceAll("-", "");
	const schema = `matching_http_${identifier}`;
	const users = ["writer", "reader"].map((name) => ({
		id: `matching-http-${identifier}-${name}`,
		name: `Fixture ${name}`,
		email: `matching-http-${identifier}-${name}@example.test`,
		emailVerified: true,
	}));
	const userIds = users.map((user) => user.id);
	const writer = users[0]!;
	const reader = users[1]!;
	const logDefinitions: Prisma.LogDefinition[] = [];
	const client = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }, { schema }),
		log: logDefinitions,
	});
	let app: INestApplication | undefined;
	try {
		await client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			for (const table of [
				"user",
				"member",
				"accessPolicy",
				"accessMember",
				"accessRole",
				"accessAudit",
				"accessMailboxGrant",
				"customerPoolSettings",
				"customerBuiltinFieldPolicy",
				"accessRoleFieldPolicy",
				"customerFieldDefinition",
			])
				await tx.$executeRawUnsafe(
					`CREATE TABLE "${schema}"."${table}" (LIKE public."${table}" INCLUDING ALL)`,
				);
			await tx.$executeRawUnsafe(
				await readFile(
					new URL(
						"../../../packages/db/prisma/migrations/20261012120000_customer_matching_settings/migration.sql",
						import.meta.url,
					),
					"utf8",
				),
			);
			await tx.user.createMany({ data: users });
			await tx.member.createMany({
				data: userIds.map((userId) => ({
					id: userId,
					userId,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				})),
			});
			await tx.accessPolicy.create({
				data: { id: WORKSPACE_ID, enabled: true },
			});
			await tx.accessRole.createMany({
				data: [
					{
						id: "writer-role",
						name: "Fixture settings writer",
						grants: [
							{ resource: "settings", action: "read", scope: "all" },
							{ resource: "settings", action: "manage", scope: "all" },
						],
					},
					{
						id: "reader-role",
						name: "Fixture settings reader",
						grants: [{ resource: "settings", action: "read", scope: "all" }],
					},
				],
			});
			await tx.accessMember.createMany({
				data: [
					{ userId: writer.id, roleIds: ["writer-role"] },
					{ userId: reader.id, roleIds: ["reader-role"] },
				],
			});
		});
		await db.user.createMany({ data: users });
		const password = randomUUID();
		const hashed = await hashPassword(password);
		await db.account.createMany({
			data: userIds.map((userId) => ({
				id: `${userId}-credential`,
				userId,
				accountId: userId,
				providerId: "credential",
				password: hashed,
			})),
		});
		const module = await Test.createTestingModule({
			imports: [
				BetterAuthModule.forRoot({ auth }),
				TRPCModule.forRoot({
					basePath: "/api/trpc",
					context: TrpcContext,
					globalMiddlewares: [DomainErrorMiddleware],
				}),
			],
			providers: [
				CustomerMatchingRouter,
				CustomerMatchingService,
				AccessService,
				TrpcContext,
				AuthMiddleware,
				DomainErrorMiddleware,
				{ provide: DATABASE, useValue: scopedDatabase(client, currentAccess) },
			],
		}).compile();
		app = module.createNestApplication(new ExpressAdapter(), {
			logger: false,
			bodyParser: false,
		});
		await app.listen(0, "127.0.0.1");
		const base = await app.getUrl();
		const query = (procedure: string, cookie?: string) =>
			fetch(`${base}/api/trpc/customerMatching.${procedure}`, {
				headers: cookie ? { cookie } : {},
			});
		const save = (input: unknown, cookie?: string) =>
			fetch(`${base}/api/trpc/customerMatching.save`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					...(cookie ? { cookie } : {}),
				},
				body: JSON.stringify(input),
			});
		const input = { section: "COUNTRY", version: 0, values: ["CN"] };
		expect((await query("settings")).status).toBe(401);
		expect((await query("catalog")).status).toBe(401);
		expect((await save(input)).status).toBe(401);
		const login = async (email: string) => {
			const response = await fetch(`${base}/api/auth/sign-in/email`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: auth.options.baseURL ?? "http://localhost:3001",
				},
				body: JSON.stringify({ email, password }),
			});
			expect(response.status).toBe(200);
			const cookie = response.headers
				.getSetCookie()
				.map((header) => header.split(";")[0])
				.join("; ");
			expect(cookie.length).toBeGreaterThan(0);
			return cookie;
		};
		const writerCookie = await login(writer.email);
		const readerCookie = await login(reader.email);
		const firstRead = await query("settings", readerCookie);
		if (firstRead.status !== 200) {
			const body = z
				.object({ error: z.object({ message: z.string() }) })
				.parse(await firstRead.json());
			throw new Error(
				`Matching read failed: ${String(body.error?.message).replaceAll(address.toString(), "<isolated database>")}`,
			);
		}
		expect(firstRead.status).toBe(200);
		expect((await query("catalog", readerCookie)).status).toBe(200);
		expect((await save(input, readerCookie)).status).toBe(403);
		const largeInvalid = {
			...input,
			section: "PRODUCT",
			values: Array.from(
				{ length: 3000 },
				(_, index) => `unknown-product-${String(index).padStart(32, "0")}`,
			),
		};
		expect(Buffer.byteLength(JSON.stringify(largeInvalid))).toBeGreaterThan(
			100 * 1024,
		);
		expect((await save(largeInvalid, writerCookie)).status).toBe(400);
		expect(
			(
				await fetch(`${base}/api/trpc/customerMatching.save?batch=1`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						cookie: writerCookie,
					},
					body: JSON.stringify({ 0: largeInvalid }),
				})
			).status,
		).toBe(400);
		expect(
			(
				await save(
					{ ...input, section: "PRODUCT", values: ["unknown-product"] },
					writerCookie,
				)
			).status,
		).toBe(400);
		expect(await client.accessAudit.count()).toBe(0);
		expect(
			(await save({ ...input, values: ["unknown"] }, writerCookie)).status,
		).toBe(400);
		expect(
			(await save({ ...input, section: "unknown" }, writerCookie)).status,
		).toBe(400);
		expect((await save({ ...input, version: -1 }, writerCookie)).status).toBe(
			400,
		);
		expect((await save({ ...input, extra: true }, writerCookie)).status).toBe(
			400,
		);
		const productCatalog = z
			.object({
				result: z.object({
					data: z.object({
						PRODUCT: z.array(
							z.object({ value: z.string(), selectable: z.boolean() }),
						),
					}),
				}),
			})
			.parse(await (await query("catalog", readerCookie)).json()).result
			.data.PRODUCT;
		expect(productCatalog).toHaveLength(11305);
		const productInput = {
			section: "PRODUCT",
			version: 0,
			values: productCatalog
				.filter((option) => option.selectable)
				.map((option) => option.value),
		};
		expect(productInput.values).toHaveLength(10048);
		expect(Buffer.byteLength(JSON.stringify(productInput))).toBeGreaterThan(
			100 * 1024,
		);
		expect((await save(productInput, readerCookie)).status).toBe(403);
		expect(
			(
				await fetch(`${base}/api/trpc/customerMatching.save?batch=1`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						cookie: writerCookie,
					},
					body: JSON.stringify({ 0: productInput }),
				})
			).status,
		).toBe(200);
		expect(
			await client.customerMatchingSettings.findUnique({
				where: { section: "PRODUCT" },
			}),
		).toMatchObject({
			values: [...productInput.values].sort(),
			version: 1,
			updatedById: writer.id,
		});
		expect(
			(
				await save(
					{
						...productInput,
						version: 1,
						values: [...productInput.values].reverse(),
					},
					writerCookie,
				)
			).status,
		).toBe(200);
		expect((await save(productInput, writerCookie)).status).toBe(409);
		const group = productCatalog.find((option) => !option.selectable);
		if (!group) throw new Error("Product category missing");
		expect(
			(
				await save(
					{ ...productInput, version: 1, values: [group.value] },
					writerCookie,
				)
			).status,
		).toBe(400);
		expect(await client.accessAudit.count()).toBe(1);
		expect((await save(input, writerCookie)).status).toBe(200);
		expect((await save(input, writerCookie)).status).toBe(409);
		expect(
			await client.customerMatchingSettings.findUnique({
				where: { section: "COUNTRY" },
			}),
		).toMatchObject({ values: ["CN"], version: 1, updatedById: writer.id });
		expect(await client.accessAudit.count()).toBe(2);
		expect((await save({ ...input, version: 1 }, writerCookie)).status).toBe(
			200,
		);
		expect(await client.accessAudit.count()).toBe(2);
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [{ resource: "settings", action: "read", scope: "all" }],
			},
		});
		expect(
			(await save({ ...input, version: 1, values: [] }, writerCookie)).status,
		).toBe(403);
		expect((await query("settings", writerCookie)).status).toBe(200);
		expect(await client.accessAudit.count()).toBe(2);
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: [] },
		});
		expect((await query("settings", readerCookie)).status).toBe(403);
		expect((await query("catalog", readerCookie)).status).toBe(403);
		expect(
			(
				await fetch(`${base}/api/auth/sign-out`, {
					method: "POST",
					headers: {
						cookie: writerCookie,
						origin: auth.options.baseURL ?? "http://localhost:3001",
					},
				})
			).status,
		).toBe(200);
		expect((await query("settings", writerCookie)).status).toBe(401);
		expect((await query("catalog", writerCookie)).status).toBe(401);
		expect(
			(await save({ ...input, version: 1, values: [] }, writerCookie)).status,
		).toBe(401);
		expect(await client.accessAudit.count()).toBe(2);
	} finally {
		await app?.close();
		await client.$disconnect();
		await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
		await db.session.deleteMany({ where: { userId: { in: userIds } } });
		await db.account.deleteMany({ where: { userId: { in: userIds } } });
		await db.accessMember.deleteMany({ where: { userId: { in: userIds } } });
		await db.member.deleteMany({ where: { userId: { in: userIds } } });
		await db.user.deleteMany({ where: { id: { in: userIds } } });
		expect(await db.user.count({ where: { id: { in: userIds } } })).toBe(0);
		expect(await db.session.count({ where: { userId: { in: userIds } } })).toBe(
			0,
		);
		expect(await db.member.count({ where: { userId: { in: userIds } } })).toBe(
			0,
		);
		expect(
			await db.accessMember.count({ where: { userId: { in: userIds } } }),
		).toBe(0);
		expect(await db.account.count({ where: { userId: { in: userIds } } })).toBe(
			0,
		);
		const remaining = await db.$queryRaw<
			Array<{ count: bigint }>
		>`SELECT count(*) FROM pg_namespace WHERE nspname=${schema}`;
		expect(remaining[0]?.count).toBe(0n);
	}
}, 60000);
