import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { AccessService } from "../src/access/access.service";
import { DATABASE } from "../src/database/database.constants";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";
import {
	customerScheduleHttpProviders,
	verifyAuthenticatedCustomerSchedules,
} from "./support/customer-schedules-http";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(database.pathname)
)
	throw Error("Owned empty schedule database required");

test("owned empty database verifies authenticated recurring schedule lifecycle and withdrawal", async () => {
	const actor = randomUUID();
	const password = randomUUID();
	expect(await db.organization.count()).toBe(0);
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned schedule",
			slug: actor,
			createdAt: new Date(),
		},
	});
	await db.user.create({
		data: {
			id: actor,
			name: "Owned actor",
			email: `${actor}@example.test`,
			emailVerified: true,
		},
	});
	await db.member.create({
		data: {
			id: actor,
			userId: actor,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({ data: { id: actor, name: actor, grants: [] } });
	await db.accessMember.create({ data: { userId: actor, roleIds: [actor] } });
	await db.company.create({
		data: { id: actor, name: "Owned schedule customer", ownerId: actor },
	});
	await db.account.create({
		data: {
			id: actor,
			accountId: actor,
			userId: actor,
			providerId: "credential",
			password: await hashPassword(password),
		},
	});
	const { auth } = await import("@crm/auth");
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
			...customerScheduleHttpProviders,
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
	try {
		await app.listen(0, "127.0.0.1");
		const login = await auth.api.signInEmail({
			body: { email: `${actor}@example.test`, password },
			asResponse: true,
		});
		expect(login.status).toBe(200);
		const cookie = login.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
		expect(cookie).toContain("session_token=");
		await verifyAuthenticatedCustomerSchedules(
			await app.getUrl(),
			cookie,
			actor,
		);
		expect(await db.customerSchedule.count()).toBe(0);
	} finally {
		await app.close();
	}
});
