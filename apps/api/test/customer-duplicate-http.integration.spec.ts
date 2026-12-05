import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { auth } from "@crm/auth";
import { db, type Prisma, PrismaClient } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { defaultCustomerDuplicatePolicy } from "@crm/db/customer-duplicate-policy";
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
import { CustomerDuplicateSettingsRouter } from "../src/companies/customer-duplicate-settings.router";
import { CustomerDuplicateSettingsService } from "../src/companies/customer-duplicate-settings.service";
import { DATABASE } from "../src/database/database.constants";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");

test("duplicate routes use real login cookies, settings grants and fresh session state", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw new Error("Isolated matching HTTP database required");
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Fixture",
			slug: "fixture",
			createdAt: new Date(),
		},
	});
	const identifier = randomUUID().replaceAll("-", "");
	const schema = `duplicate_http_${identifier}`;
	const users = ["writer", "reader"].map((name) => ({
		id: `matching-http-${identifier}-${name}`,
		name: `Fixture ${name}`,
		email: `matching-http-${identifier}-${name}@example.test`,
		emailVerified: true,
	}));
	const userIds = users.map((user) => user.id);
	const writer = users[0];
	const reader = users[1];
	if (!writer || !reader) throw new Error("Role fixtures required");
	const logDefinitions: Prisma.LogDefinition[] = [];
	const client = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }),
		log: logDefinitions,
	});
	let app: INestApplication | undefined;
	try {
		await client.$transaction(async (tx) => {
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
				CustomerDuplicateSettingsRouter,
				CustomerDuplicateSettingsService,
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
			fetch(`${base}/api/trpc/customerDuplicate.${procedure}`, {
				headers: cookie ? { cookie } : {},
			});
		const save = (input: unknown, cookie?: string) =>
			fetch(`${base}/api/trpc/customerDuplicate.save`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					...(cookie ? { cookie } : {}),
				},
				body: JSON.stringify(input),
			});
		const input = defaultCustomerDuplicatePolicy("CUSTOMER");
		expect((await query("settings")).status).toBe(401);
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
		expect((await save(input, readerCookie)).status).toBe(403);

		expect((await save({ ...input, version: -1 }, writerCookie)).status).toBe(
			400,
		);
		expect((await save({ ...input, extra: true }, writerCookie)).status).toBe(
			400,
		);
		expect(
			(await save({ ...input, scenario: "unknown" }, writerCookie)).status,
		).toBe(400);
		expect(await client.accessAudit.count()).toBe(0);
		expect((await save(input, writerCookie)).status).toBe(200);
		expect((await save(input, writerCookie)).status).toBe(409);
		expect(
			await client.customerDuplicateSettings.findUnique({
				where: { scenario: "CUSTOMER" },
			}),
		).toMatchObject({ version: 1, updatedById: writer.id });
		expect(await client.accessAudit.count()).toBe(1);
		expect((await save({ ...input, version: 1 }, writerCookie)).status).toBe(
			200,
		);
		expect(await client.accessAudit.count()).toBe(1);
		await client.user.update({
			where: { id: writer.id },
			data: { disabledAt: new Date() },
		});
		expect((await query("settings", writerCookie)).status).toBe(403);
		expect(
			(await save({ ...input, version: 1, emailMode: "SUFFIX" }, writerCookie))
				.status,
		).toBe(403);
		expect(await client.accessAudit.count()).toBe(1);
		await client.user.update({
			where: { id: writer.id },
			data: { disabledAt: null },
		});
		expect((await query("settings", writerCookie)).status).toBe(200);
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [{ resource: "settings", action: "read", scope: "all" }],
			},
		});
		expect(
			(await save({ ...input, version: 1, emailMode: "SUFFIX" }, writerCookie))
				.status,
		).toBe(403);
		expect((await query("settings", writerCookie)).status).toBe(200);
		expect(await client.accessAudit.count()).toBe(1);
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: [] },
		});
		expect((await query("settings", readerCookie)).status).toBe(403);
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
		expect(
			(await save({ ...input, version: 1, emailMode: "SUFFIX" }, writerCookie))
				.status,
		).toBe(401);
		expect(await client.accessAudit.count()).toBe(1);
	} finally {
		await app?.close();
		await client.$disconnect();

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
