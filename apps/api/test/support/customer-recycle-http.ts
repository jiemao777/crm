import { expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { auth } from "@crm/auth";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { INestApplication } from "@nestjs/common";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { z } from "zod";
import { AccessService } from "../../src/access/access.service";
import { CustomerRecycleRouter } from "../../src/companies/customer-recycle.router";
import { CustomerRecycleService } from "../../src/companies/customer-recycle.service";
import { DATABASE } from "../../src/database/database.constants";
import { AuthMiddleware } from "../../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../../src/trpc/trpc.context";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./owned-mail-database";

export async function verifyCustomerRecycleHttp(
	actorId: string,
	service: CustomerRecycleService,
	prepareBatch: () => Promise<{
		items: Array<{
			companyId: string;
			expectedVersion: number;
			requestId: string;
		}>;
	}>,
) {
	const address = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	if (await db.user.count({ where: { id: actorId } }))
		throw new Error("Fresh fixture actor required");
	let app: INestApplication | undefined;
	try {
		const email = `${actorId}@ingcho.com`;
		const password = randomUUID();
		await db.user.create({
			data: {
				id: actorId,
				name: "Recycle fixture",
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
		await db.accessRole.create({
			data: {
				id: actorId,
				name: actorId,
				grants: [
					{ resource: "settings", action: "manage_recycle_bin", scope: "all" },
				],
			},
		});
		await db.accessMember.create({
			data: { userId: actorId, roleIds: [actorId] },
		});
		const module = await Test.createTestingModule({
			imports: [
				TRPCModule.forRoot({
					basePath: "/api/trpc",
					context: TrpcContext,
					globalMiddlewares: [DomainErrorMiddleware],
				}),
			],
			providers: [
				CustomerRecycleRouter,
				{ provide: CustomerRecycleService, useValue: service },
				TrpcContext,
				AuthMiddleware,
				DomainErrorMiddleware,
				AccessService,
				{ provide: DATABASE, useValue: db },
			],
		}).compile();
		app = module.createNestApplication(new ExpressAdapter(), { logger: false });
		await app.listen(0, "127.0.0.1");
		const base = await app.getUrl();
		const login = await auth.api.signInEmail({
			body: { email, password },
			asResponse: true,
		});
		expect(login.status).toBe(200);
		const cookie = login.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
		const rpc = async (name: string, input: unknown, mutation = false) => {
			const endpoint = `${base}/api/trpc/customerRecycle.${name}?batch=1`;
			const payload = JSON.stringify({ "0": input });
			const response = await fetch(
				mutation
					? endpoint
					: `${endpoint}&input=${encodeURIComponent(payload)}`,
				{
					method: mutation ? "POST" : "GET",
					headers: { cookie, "content-type": "application/json" },
					...(mutation ? { body: payload } : {}),
				},
			);
			expect(response.status).toBe(200);
			return z
				.array(z.object({ result: z.object({ data: z.unknown() }) }))
				.parse(await response.json())[0]?.result.data;
		};
		const state = z
			.object({ expectedVersion: z.number(), recycled: z.boolean() })
			.parse(await rpc("prepare", { companyId: "fixture-company" }));
		expect(state).toEqual({ expectedVersion: 3, recycled: false });
		await rpc(
			"recycle",
			{
				companyId: "fixture-company",
				expectedVersion: state.expectedVersion,
				requestId: randomUUID(),
			},
			true,
		);
		expect(
			z.object({ total: z.number() }).parse(await rpc("list", {})).total,
		).toBe(1);
		const restore = {
			companyId: "fixture-company",
			expectedVersion: 4,
			requestId: randomUUID(),
		};
		const receipt = await rpc("restore", restore, true);
		expect(await rpc("restore", restore, true)).toEqual(receipt);
		expect(
			z.object({ total: z.number() }).parse(await rpc("list", {})).total,
		).toBe(0);
		const batch = await prepareBatch();
		expect(
			z.object({ total: z.number() }).parse(await rpc("list", {})).total,
		).toBe(2);
		const batchReceipt = await rpc("restoreMany", batch, true);
		expect(
			z.object({ receipts: z.array(z.unknown()) }).parse(batchReceipt).receipts,
		).toHaveLength(2);
		expect(await rpc("restoreMany", batch, true)).toEqual(batchReceipt);
		expect(
			z.object({ total: z.number() }).parse(await rpc("list", {})).total,
		).toBe(0);
	} finally {
		await app?.close();
		await db.accessMember.deleteMany({ where: { userId: actorId } });
		await db.accessRole.deleteMany({ where: { id: actorId } });
		await db.session.deleteMany({ where: { userId: actorId } });
		await db.account.deleteMany({ where: { userId: actorId } });
		await db.member.deleteMany({ where: { userId: actorId } });
		await db.user.deleteMany({ where: { id: actorId } });
		expect(await db.user.count({ where: { id: actorId } })).toBe(0);
	}
}
