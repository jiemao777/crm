import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { auth } from "@crm/auth";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { AccessService } from "../src/access/access.service";
import { CompaniesRouter } from "../src/companies/companies.router";
import { CustomerRecycleRouter } from "../src/companies/customer-recycle.router";
import { CustomerRecycleService } from "../src/companies/customer-recycle.service";
import { DATABASE } from "../src/database/database.constants";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";
import { customerScheduleHttpProviders } from "./support/customer-schedules-http";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

let cleanWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	cleanWorkspace = await createOwnedCustomerWorkspace();
});
afterAll(async () => {
	await cleanWorkspace?.();
});

test("recycle HTTP routes reject anonymous callers and omit the direct delete route", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	const module = await Test.createTestingModule({
		imports: [
			TRPCModule.forRoot({
				basePath: "/api/trpc",
				context: TrpcContext,
				globalMiddlewares: [DomainErrorMiddleware],
			}),
		],
		providers: [
			...customerScheduleHttpProviders.map((provider) =>
				typeof provider === "function" && provider !== CompaniesRouter
					? { provide: provider, useValue: {} }
					: provider,
			),
			CustomerRecycleRouter,
			CustomerRecycleService,
			TrpcContext,
			AuthMiddleware,
			DomainErrorMiddleware,
			AccessService,
			{ provide: DATABASE, useValue: db },
		],
	}).compile();
	const app = module.createNestApplication(new ExpressAdapter(), {
		logger: false,
	});
	const actorId = `recycle-http-${randomUUID()}`;
	const email = `${actorId}@ingcho.com`;
	try {
		await app.listen(0, "127.0.0.1");
		const base = await app.getUrl();
		for (const procedure of [
			"list",
			"prepare",
			"recycle",
			"restore",
			"restoreMany",
		]) {
			const mutation = ["recycle", "restore", "restoreMany"].includes(
				procedure,
			);
			const transition = {
				companyId: "fixture-company",
				requestId: randomUUID(),
				expectedVersion: 1,
			};
			const input =
				procedure === "list"
					? {}
					: procedure === "prepare"
						? { companyId: "fixture-company" }
						: procedure === "restoreMany"
							? { items: [transition] }
							: transition;
			const payload = JSON.stringify({ "0": input });
			const endpoint = `${base}/api/trpc/customerRecycle.${procedure}?batch=1`;
			const response = await fetch(
				mutation
					? endpoint
					: `${endpoint}&input=${encodeURIComponent(payload)}`,
				{
					method: mutation ? "POST" : "GET",
					headers: { "content-type": "application/json" },
					...(mutation ? { body: payload } : {}),
				},
			);
			expect(response.status).toBe(401);
			expect(JSON.stringify(await response.json())).toContain("UNAUTHORIZED");
		}
		const password = randomUUID();
		await db.user.create({
			data: {
				id: actorId,
				name: "Recycle HTTP fixture",
				email,
				emailVerified: true,
			},
		});
		await db.member.create({
			data: {
				id: actorId,
				organizationId: WORKSPACE_ID,
				userId: actorId,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.account.create({
			data: {
				id: actorId,
				accountId: actorId,
				userId: actorId,
				providerId: "credential",
				password: await hashPassword(password),
			},
		});
		const login = await auth.api.signInEmail({
			body: { email, password },
			asResponse: true,
		});
		expect(login.status).toBe(200);
		const cookie = login.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
		expect(cookie).toContain("session_token=");
		const listUrl = `${base}/api/trpc/customerRecycle.list?batch=1&input=${encodeURIComponent(JSON.stringify({ "0": {} }))}`;
		const denied = await fetch(listUrl, { headers: { cookie } });
		expect(denied.status).toBe(403);
		expect(JSON.stringify(await denied.json())).toContain("FORBIDDEN");
		const restoreMany = () =>
			fetch(`${base}/api/trpc/customerRecycle.restoreMany?batch=1`, {
				method: "POST",
				headers: { cookie, "content-type": "application/json" },
				body: JSON.stringify({
					"0": {
						items: [
							{
								companyId: "fixture-company",
								requestId: randomUUID(),
								expectedVersion: 1,
							},
						],
					},
				}),
			});
		const batchDenied = await restoreMany();
		expect(batchDenied.status).toBe(403);
		expect(JSON.stringify(await batchDenied.json())).toContain("FORBIDDEN");
		await db.session.deleteMany({ where: { userId: actorId } });
		const loggedOut = await fetch(listUrl, { headers: { cookie } });
		expect(loggedOut.status).toBe(401);
		const batchLoggedOut = await restoreMany();
		expect(batchLoggedOut.status).toBe(401);
		expect(JSON.stringify(await batchLoggedOut.json())).toContain(
			"UNAUTHORIZED",
		);
		const deleted = await fetch(`${base}/api/trpc/companies.delete?batch=1`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ "0": { id: "fixture-company" } }),
		});
		expect(deleted.status).toBe(404);
	} finally {
		await app.close();
		await db.session.deleteMany({ where: { userId: actorId } });
		await db.account.deleteMany({ where: { userId: actorId } });
		await db.member.deleteMany({ where: { userId: actorId } });
		await db.user.deleteMany({ where: { id: actorId } });
		expect(await db.user.count({ where: { id: actorId } })).toBe(0);
		expect(await db.session.count({ where: { userId: actorId } })).toBe(0);
	}
});
