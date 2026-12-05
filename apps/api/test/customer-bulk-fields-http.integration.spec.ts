import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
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
import { CompaniesRouter } from "../src/companies/companies.router";
import { CustomerBulkFieldsService } from "../src/companies/customer-bulk-fields.service";
import { CustomerDuplicateSearchService } from "../src/companies/customer-duplicate-search.service";
import { customerDuplicateSearchPreferenceInput } from "../src/companies/customer-duplicate-search-preferences.contracts";
import { CustomerDuplicateSearchPreferencesService } from "../src/companies/customer-duplicate-search-preferences.service";
import { CustomerListPreferencesService } from "../src/companies/customer-list-preferences.service";
import { DATABASE } from "../src/database/database.constants";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");

test("bulk fields use real login and reject mixed scope, revocation and old sessions", async () => {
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
	let racing = false;
	let beforeTransaction: (() => Promise<void>) | undefined;
	let afterStageLookup: (() => Promise<void>) | undefined;
	let arrivals = 0;
	let releaseRace: (() => void) | undefined;
	const raceGate = new Promise<void>((resolve) => {
		releaseRace = resolve;
	});
	const database = scopedDatabase(client, currentAccess);
	const observedDatabase = new Proxy(database, {
		get(target, key, receiver) {
			if (key === "$transaction" && afterStageLookup) {
				return async (
					operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
					options: { isolationLevel: Prisma.TransactionIsolationLevel },
				) =>
					target.$transaction(async (tx) => {
						const stage = new Proxy(tx.customerStage, {
							get(delegate, method, innerReceiver) {
								if (method !== "findUnique")
									return Reflect.get(delegate, method, innerReceiver);
								return async (input: Prisma.CustomerStageFindUniqueArgs) => {
									const row = await delegate.findUnique(input);
									const pending = afterStageLookup;
									afterStageLookup = undefined;
									await pending?.();
									return row;
								};
							},
						});
						return operation(
							new Proxy(tx, {
								get(transaction, property, transactionReceiver) {
									return property === "customerStage"
										? stage
										: Reflect.get(transaction, property, transactionReceiver);
								},
							}),
						);
					}, options);
			}
			if (key === "$transaction" && beforeTransaction) {
				return async (
					operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
					options: { isolationLevel: Prisma.TransactionIsolationLevel },
				) => {
					const pending = beforeTransaction;
					beforeTransaction = undefined;
					await pending?.();
					return target.$transaction(operation, options);
				};
			}
			if (key !== "$transaction" || !racing)
				return Reflect.get(target, key, receiver);
			return async (
				operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
				options: { isolationLevel: Prisma.TransactionIsolationLevel },
			) =>
				target.$transaction(async (tx) => {
					let held = false;
					const member = new Proxy(tx.member, {
						get(delegate, method, innerReceiver) {
							if (method !== "findUnique")
								return Reflect.get(delegate, method, innerReceiver);
							return async (input: Prisma.MemberFindUniqueArgs) => {
								const row = await delegate.findUnique(input);
								if (!held) {
									held = true;
									arrivals++;
									if (arrivals === 2) releaseRace?.();
									await raceGate;
								}
								return row;
							};
						},
					});
					return operation(
						new Proxy(tx, {
							get(transaction, property, transactionReceiver) {
								return property === "member"
									? member
									: Reflect.get(transaction, property, transactionReceiver);
							},
						}),
					);
				}, options);
		},
	});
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
							{ resource: "company", action: "duplicate_search", scope: "all" },
							{ resource: "company", action: "read", scope: "all" },
							{ resource: "contact", action: "read", scope: "all" },
						],
					},
					{
						id: "reader-role",
						name: "Fixture settings reader",
						grants: [
							{ resource: "company", action: "read", scope: "own" },
							{ resource: "company", action: "duplicate_search", scope: "all" },
						],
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
				CompaniesRouter,
				CustomerBulkFieldsService,
				CustomerDuplicateSearchService,
				CustomerDuplicateSearchPreferencesService,
				CustomerListPreferencesService,
				AccessService,
				TrpcContext,
				AuthMiddleware,
				DomainErrorMiddleware,
				{ provide: DATABASE, useValue: observedDatabase },
			],
		})
			.useMocker(() => ({}))
			.compile();
		app = module.createNestApplication(new ExpressAdapter(), {
			logger: false,
			bodyParser: false,
		});
		await app.listen(0, "127.0.0.1");
		const base = await app.getUrl();

		await client.company.createMany({
			data: [
				{
					id: "search-reader",
					name: "Visible Reader",
					ownerId: reader.id,
					customerType: "CUSTOMER",
				},
				{
					id: "search-writer",
					name: "Visible Writer",
					ownerId: writer.id,
					customerType: "CUSTOMER",
				},
				{
					id: "search-pool",
					name: "Visible Pool",
					customerType: "CUSTOMER",
					poolState: "PUBLIC",
					poolEnteredAt: new Date(),
					poolEntryMethod: "MANUAL",
				},
			],
		});
		await client.contact.create({
			data: {
				id: "search-contact",
				firstName: "Private contact",
				companyId: "search-reader",
				ownerId: writer.id,
				email: "private@search.example.test",
			},
		});
		await client.contact.create({
			data: {
				id: "search-pool-contact",
				firstName: "Pool Contact",
				email: "pool@public.example.test",
				companyId: "search-pool",
				ownerId: writer.id,
			},
		});
		const query = (input: unknown, cookie?: string) =>
			fetch(
				`${base}/api/trpc/companies.duplicateSearch?input=${encodeURIComponent(JSON.stringify(input))}`,
				{ headers: cookie ? { cookie } : {} },
			);
		const input = { field: "NAME", query: "visible", page: 0, pageSize: 20 };
		expect((await query(input)).status).toBe(401);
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
		const bulkInput = {
			companyIds: ["search-writer"],
			field: "customerStarRating",
			value: 4,
		};
		const bulk = (input: unknown, cookie?: string) =>
			fetch(`${base}/api/trpc/companies.applyBulkField`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					...(cookie ? { cookie } : {}),
				},
				body: JSON.stringify(input),
			});
		expect((await bulk(bulkInput)).status).toBe(401);
		expect((await bulk(bulkInput, readerCookie)).status).toBe(403);
		expect((await bulk(bulkInput, writerCookie)).status).toBe(403);
		const originalWriterRole = await client.accessRole.findUniqueOrThrow({
			where: { id: "writer-role" },
		});
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "company", action: "update", scope: "own" },
					{ resource: "company", action: "duplicate_search", scope: "all" },
					{ resource: "contact", action: "read", scope: "all" },
				],
			},
		});
		const success = await bulk(bulkInput, writerCookie);
		expect(success.status).toBe(200);
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: "search-writer" },
				})
			).customerStarRating,
		).toBe(4);
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: "search-reader" },
				})
			).customerStarRating,
		).toBeNull();
		const history = await client.customerHistoryEvent.count();
		expect(history).toBe(1);
		expect((await bulk(bulkInput, writerCookie)).status).toBe(200);
		expect(await client.customerHistoryEvent.count()).toBe(history);
		expect(
			(
				await bulk(
					{
						...bulkInput,
						companyIds: ["search-writer", "search-reader"],
						value: 5,
					},
					writerCookie,
				)
			).status,
		).toBe(404);
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: "search-writer" },
				})
			).customerStarRating,
		).toBe(4);
		expect(await client.customerHistoryEvent.count()).toBe(history);
		for (const invalid of [
			{ ...bulkInput, companyIds: ["search-writer", "search-writer"] },
			{ ...bulkInput, value: 6 },
			{ ...bulkInput, userId: reader.id },
		])
			expect((await bulk(invalid, writerCookie)).status).toBe(400);
		expect(
			(
				await bulk(
					{ ...bulkInput, field: "customerStageId", value: "missing-stage" },
					writerCookie,
				)
			).status,
		).toBe(404);
		expect(await client.customerHistoryEvent.count()).toBe(history);
		await client.customerStage.create({
			data: { id: "bulk-stage", name: "Fixture stage", color: "#000000" },
		});
		await client.customerBusinessType.create({
			data: { id: "bulk-type", name: "Fixture type" },
		});
		for (const [field, value] of [
			["purchaseIntent", "HIGH"],
			["annualPurchaseBand", "USD_1K_TO_5K"],
			["businessTypeId", "bulk-type"],
			["customerStageId", "bulk-stage"],
		] as const) {
			expect(
				(
					await bulk(
						{ companyIds: ["search-writer"], field, value },
						writerCookie,
					)
				).status,
			).toBe(200);
			const saved = await client.company.findUniqueOrThrow({
				where: { id: "search-writer" },
			});
			expect(saved[field]).toBe(value);
			expect(
				(
					await client.company.findUniqueOrThrow({
						where: { id: "search-reader" },
					})
				)[field],
			).toBeNull();
			const count = await client.customerHistoryEvent.count();
			expect(
				(
					await bulk(
						{ companyIds: ["search-writer"], field, value },
						writerCookie,
					)
				).status,
			).toBe(200);
			expect(await client.customerHistoryEvent.count()).toBe(count);
		}
		expect(await client.customerHistoryEvent.count()).toBe(history + 4);
		racing = true;
		const competing = await Promise.all([
			bulk({ ...bulkInput, value: 2 }, writerCookie),
			bulk({ ...bulkInput, value: 5 }, writerCookie),
		]);
		racing = false;
		expect(arrivals).toBe(2);
		expect(competing.map((response) => response.status).sort()).toEqual([
			200, 409,
		]);
		const winner = competing[0]?.status === 200 ? 2 : 5;
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: "search-writer" },
				})
			).customerStarRating,
		).toBe(winner);
		expect(await client.customerHistoryEvent.count()).toBe(history + 5);
		let revokedBetweenChecks = false;
		beforeTransaction = async () => {
			await client.accessRole.update({
				where: { id: "writer-role" },
				data: { grants: originalWriterRole.grants as Prisma.InputJsonValue },
			});
			revokedBetweenChecks = true;
		};
		expect((await bulk({ ...bulkInput, value: 5 }, writerCookie)).status).toBe(
			403,
		);
		expect(revokedBetweenChecks).toBe(true);
		expect(await client.customerHistoryEvent.count()).toBe(history + 5);
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: "search-writer" },
				})
			).customerStarRating,
		).toBe(winner);

		await client.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					...(originalWriterRole.grants as Prisma.InputJsonArray),
					{ resource: "company", action: "update", scope: "own" },
				],
			},
		});
		await client.customerStage.create({
			data: {
				id: "deleted-during-request",
				name: "Removed fixture stage",
				color: "#000000",
			},
		});
		let deletedBetweenChecks = false;
		beforeTransaction = async () => {
			await client.customerStage.delete({
				where: { id: "deleted-during-request" },
			});
			deletedBetweenChecks = true;
		};
		expect(
			(
				await bulk(
					{
						companyIds: ["search-writer"],
						field: "customerStageId",
						value: "deleted-during-request",
					},
					writerCookie,
				)
			).status,
		).toBe(404);
		expect(deletedBetweenChecks).toBe(true);
		await client.customerStage.create({
			data: {
				id: "removed-after-validation",
				name: "Late removal fixture",
				color: "#000000",
			},
		});
		let removedAfterValidation = false;
		afterStageLookup = async () => {
			await client.customerStage.delete({
				where: { id: "removed-after-validation" },
			});
			removedAfterValidation = true;
		};
		expect(
			(
				await bulk(
					{
						companyIds: ["search-writer"],
						field: "customerStageId",
						value: "removed-after-validation",
					},
					writerCookie,
				)
			).status,
		).toBe(409);
		expect(removedAfterValidation).toBe(true);
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: "search-writer" },
				})
			).customerStageId,
		).toBe("bulk-stage");
		expect(await client.customerHistoryEvent.count()).toBe(history + 5);
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: originalWriterRole.grants as Prisma.InputJsonValue },
		});
		const preferenceRequest = (cookie?: string, input?: unknown) =>
			fetch(
				`${base}/api/trpc/companies.${input === undefined ? "duplicateSearchPreferences" : "saveDuplicateSearchPreferences"}`,
				{
					method: input === undefined ? "GET" : "POST",
					headers: {
						...(cookie ? { cookie } : {}),
						"content-type": "application/json",
					},
					...(input === undefined ? {} : { body: JSON.stringify(input) }),
				},
			);
		expect((await preferenceRequest()).status).toBe(401);
		const preferenceDefaults = await preferenceRequest(readerCookie);
		expect(preferenceDefaults.status).toBe(200);
		const parsePreferences = async (response: Response) =>
			z
				.object({
					result: z.object({ data: customerDuplicateSearchPreferenceInput }),
				})
				.parse(await response.json()).result.data;
		const defaults = await parsePreferences(preferenceDefaults);
		expect(defaults.version).toBeNull();
		const preferenceInput = { ...defaults, visibleColumns: ["number", "name"] };
		expect(
			(await preferenceRequest(readerCookie, preferenceInput)).status,
		).toBe(200);
		expect(
			(await preferenceRequest(readerCookie, preferenceInput)).status,
		).toBe(409);
		expect(
			(
				await preferenceRequest(readerCookie, {
					...preferenceInput,
					version: 1,
					visibleColumns: ["name"],
				})
			).status,
		).toBe(400);
		expect(
			(
				await preferenceRequest(readerCookie, {
					...preferenceInput,
					version: 1,
					userId: writer.id,
				})
			).status,
		).toBe(400);
		const otherPreference = await preferenceRequest(writerCookie);
		expect(otherPreference.status).toBe(200);
		expect((await parsePreferences(otherPreference)).version).toBeNull();
		const parseRows = async (response: Response) =>
			z
				.object({
					result: z.object({
						data: z.object({
							total: z.number(),
							rows: z.array(
								z.object({
									id: z.string(),
									name: z.string(),
									contacts: z.array(
										z.object({ id: z.string(), email: z.string().nullable() }),
									),
								}),
							),
						}),
					}),
				})
				.parse(await response.json()).result.data;
		const own = await query(input, readerCookie);
		expect(own.status).toBe(200);
		const ownRows = await parseRows(own);
		expect(ownRows.rows.map((row) => row.id)).toEqual(["search-reader"]);
		expect(ownRows.rows[0]?.contacts).toEqual([]);
		const all = await query(input, writerCookie);
		expect(all.status).toBe(200);
		const allRows = await parseRows(all);
		expect(allRows.total).toBe(2);
		expect(
			allRows.rows.find((row) => row.id === "search-reader")?.contacts,
		).toEqual([{ id: "search-contact", email: "***@***.***" }]);
		expect((await query({ ...input, query: " " }, readerCookie)).status).toBe(
			400,
		);
		expect(
			(await query({ ...input, pageSize: 1000 }, readerCookie)).status,
		).toBe(400);
		expect((await query({ ...input, extra: true }, readerCookie)).status).toBe(
			400,
		);
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		expect((await query(input, readerCookie)).status).toBe(403);
		expect((await preferenceRequest(readerCookie)).status).toBe(403);
		expect(
			(
				await preferenceRequest(readerCookie, {
					...preferenceInput,
					version: 1,
				})
			).status,
		).toBe(403);
		await client.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: false },
		});
		expect((await query(input, readerCookie)).status).toBe(403);
		await client.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: true },
		});
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "company", action: "duplicate_search", scope: "all" },
				],
			},
		});
		expect((await parseRows(await query(input, readerCookie))).total).toBe(1);
		const email = { ...input, field: "EMAIL", query: "private@search" };
		expect((await parseRows(await query(email, readerCookie))).total).toBe(0);
		expect((await parseRows(await query(email, writerCookie))).total).toBe(1);
		const maskedEmail = await parseRows(
			await query({ ...email, query: "private@" }, writerCookie),
		);
		expect(maskedEmail.rows[0]?.contacts).toEqual([
			{ id: "search-contact", email: "private@**************.test" },
		]);
		expect(JSON.stringify(maskedEmail)).not.toContain(
			"private@search.example.test",
		);
		const revealedEmail = await parseRows(
			await query(
				{ ...email, query: "private@search.example.test" },
				writerCookie,
			),
		);
		expect(revealedEmail.rows[0]?.contacts).toEqual([
			{ id: "search-contact", email: "private@search.example.test" },
		]);
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "company", action: "duplicate_search", scope: "all" },
					{ resource: "contact", action: "read", scope: "all" },
					{ resource: "customer_pool", action: "read", scope: "all" },
				],
			},
		});
		expect(
			(
				await parseRows(
					await query({ ...input, query: "Visible Pool" }, writerCookie),
				)
			).rows.map((row) => row.id),
		).toEqual(["search-pool"]);
		expect(
			(
				await parseRows(
					await query({ ...input, query: "Visible Pool" }, writerCookie),
				)
			).rows[0]?.contacts,
		).toEqual([{ id: "search-pool-contact", email: "***@***.***" }]);
		expect(
			(
				await parseRows(
					await query(
						{ ...input, field: "EMAIL", query: "pool@public.example.test" },
						writerCookie,
					),
				)
			).rows[0]?.contacts,
		).toEqual([
			{ id: "search-pool-contact", email: "pool@public.example.test" },
		]);
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "company", action: "duplicate_search", scope: "all" },
					{ resource: "customer_pool", action: "read", scope: "all" },
				],
			},
		});
		expect(
			(
				await parseRows(
					await query({ ...input, query: "Visible Pool" }, writerCookie),
				)
			).rows[0]?.contacts,
		).toEqual([]);
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "company", action: "duplicate_search", scope: "all" },
				],
			},
		});
		expect(
			(await parseRows(await query(input, writerCookie))).rows.map(
				(row) => row.id,
			),
		).toEqual(["search-writer"]);
		expect((await parseRows(await query(email, writerCookie))).total).toBe(0);
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: [] },
		});
		expect((await query(input, readerCookie)).status).toBe(403);
		await client.user.update({
			where: { id: writer.id },
			data: { disabledAt: new Date() },
		});
		expect((await query(input, writerCookie)).status).toBe(403);
		await client.user.update({
			where: { id: writer.id },
			data: { disabledAt: null },
		});
		const boundaryIds = Array.from(
			{ length: 201 },
			(_, index) => `bulk-boundary-${index}`,
		);
		const boundaryRole = await client.accessRole.findUniqueOrThrow({
			where: { id: "writer-role" },
		});
		if (!Array.isArray(boundaryRole.grants))
			throw Error("Fixture grants array required");
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "company", action: "update", scope: "own" },
				],
			},
		});
		try {
			await client.company.createMany({
				data: boundaryIds.map((id) => ({ id, name: id, ownerId: writer.id })),
			});
			const oversized = await bulk(
				{ companyIds: boundaryIds, field: "customerStarRating", value: 3 },
				writerCookie,
			);
			expect(oversized.status).toBe(400);
			expect(
				await client.company.count({
					where: { id: { in: boundaryIds }, customerStarRating: { not: null } },
				}),
			).toBe(0);
			expect(
				await client.customerHistoryEvent.count({
					where: { companyId: { in: boundaryIds } },
				}),
			).toBe(0);
			expect(
				await client.accessAudit.count({
					where: { targetId: { in: boundaryIds } },
				}),
			).toBe(0);
			const accepted = await bulk(
				{
					companyIds: boundaryIds.slice(0, 200),
					field: "customerStarRating",
					value: 3,
				},
				writerCookie,
			);
			expect(accepted.status).toBe(200);
			expect(
				await client.company.count({
					where: { id: { in: boundaryIds }, customerStarRating: 3 },
				}),
			).toBe(200);
			expect(
				(
					await client.company.findUniqueOrThrow({
						where: { id: boundaryIds[200] },
					})
				).customerStarRating,
			).toBeNull();
			expect(
				await client.customerHistoryEvent.count({
					where: { companyId: { in: boundaryIds } },
				}),
			).toBe(200);
		} finally {
			await client.accessAudit.deleteMany({
				where: { targetId: { in: boundaryIds } },
			});
			await client.company.deleteMany({ where: { id: { in: boundaryIds } } });
			await client.accessRole.update({
				where: { id: "writer-role" },
				data: { grants: boundaryRole.grants },
			});
		}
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
		expect((await query(input, writerCookie)).status).toBe(401);
		expect((await bulk(bulkInput, writerCookie)).status).toBe(401);
		expect(await client.company.count()).toBe(3);
		expect(await client.contact.count()).toBe(2);
		expect(await client.accessAudit.count()).toBe(1);
	} finally {
		beforeTransaction = undefined;
		afterStageLookup = undefined;
		racing = false;
		releaseRace?.();
		await app?.close();
		await db.company.deleteMany({
			where: { id: { in: ["search-reader", "search-writer", "search-pool"] } },
		});
		await client.$disconnect();

		await db.accessAudit.deleteMany({ where: { actorId: { in: userIds } } });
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
	}
}, 60000);
