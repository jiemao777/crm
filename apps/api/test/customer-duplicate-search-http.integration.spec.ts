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
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { CompaniesRouter } from "../src/companies/companies.router";
import { CustomerDuplicateSearchService } from "../src/companies/customer-duplicate-search.service";
import { customerDuplicateSearchPreferenceInput } from "../src/companies/customer-duplicate-search-preferences.contracts";
import { CustomerDuplicateSearchPreferencesService } from "../src/companies/customer-duplicate-search-preferences.service";
import { CustomerListPreferencesService } from "../src/companies/customer-list-preferences.service";
import { ContactsRouter } from "../src/contacts/contacts.router";
import { ContactsService } from "../src/contacts/contacts.service";
import { DATABASE } from "../src/database/database.constants";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");

test("duplicate search uses real company router, login and fresh record scopes", async () => {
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
				ContactsRouter,
				ContactsService,
				{
					provide: AgentTriggerService,
					useValue: { contactCreated: async () => undefined },
				},
				CustomerDuplicateSearchService,
				CustomerDuplicateSearchPreferencesService,
				CustomerListPreferencesService,
				AccessService,
				TrpcContext,
				AuthMiddleware,
				DomainErrorMiddleware,
				{ provide: DATABASE, useValue: scopedDatabase(client, currentAccess) },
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
					poolPreviousOwnerId: writer.id,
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
		const listPreference = {
			view: "scope:mine",
			hiddenColumns: ["domain"],
			sort: "name",
			dir: "asc",
			version: null,
		};
		const saveListPreference = (cookie?: string) =>
			fetch(`${base}/api/trpc/companies.saveListPreference`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					...(cookie ? { cookie } : {}),
				},
				body: JSON.stringify(listPreference),
			});
		expect((await saveListPreference()).status).toBe(401);
		expect((await saveListPreference(readerCookie)).status).toBe(200);
		const savedReaderPreference =
			await client.customerListPreference.findUniqueOrThrow({
				where: { userId_view: { userId: reader.id, view: "scope:mine" } },
			});
		expect(savedReaderPreference.hiddenColumns).toEqual(["domain"]);
		expect(savedReaderPreference.sort).toBe("name");
		expect(savedReaderPreference.dir).toBe("asc");
		expect((await saveListPreference(readerCookie)).status).toBe(409);
		expect(
			await client.customerListPreference.count({
				where: { userId: writer.id },
			}),
		).toBe(0);
		const savedReaderRole = await client.accessRole.findUniqueOrThrow({
			where: { id: "reader-role" },
		});
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: {
				grants: [{ resource: "customer_pool", action: "read", scope: "all" }],
			},
		});
		const publicPreferenceInput = {
			view: "pool:all",
			hiddenColumns: ["source"],
			columnOrder: ["country", "name"],
			sort: "country",
			dir: "asc",
			version: null,
		};
		const savePublicPreference = () =>
			fetch(`${base}/api/trpc/companies.saveListPreference`, {
				method: "POST",
				headers: { "content-type": "application/json", cookie: readerCookie },
				body: JSON.stringify(publicPreferenceInput),
			});
		expect((await savePublicPreference()).status).toBe(200);
		expect((await saveListPreference(readerCookie)).status).toBe(403);
		expect((await savePublicPreference()).status).toBe(409);
		const publicPreferenceRow =
			await client.customerListPreference.findUniqueOrThrow({
				where: { userId_view: { userId: reader.id, view: "pool:all" } },
			});
		expect(publicPreferenceRow.columnOrder).toEqual(["country", "name"]);
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: [] },
		});
		expect((await saveListPreference(readerCookie)).status).toBe(403);
		expect((await savePublicPreference()).status).toBe(403);
		expect(
			await client.customerListPreference.findUniqueOrThrow({
				where: { userId_view: { userId: reader.id, view: "pool:all" } },
			}),
		).toEqual(publicPreferenceRow);
		expect(
			await client.customerListPreference.findUniqueOrThrow({
				where: { userId_view: { userId: reader.id, view: "scope:mine" } },
			}),
		).toEqual(savedReaderPreference);
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: savedReaderRole.grants ?? [] },
		});
		const originalWriterRole = await client.accessRole.findUniqueOrThrow({
			where: { id: "writer-role" },
		});
		const nicknameGrants = [
			{ resource: "company", action: "update", scope: "own" },
			{ resource: "company", action: "duplicate_search", scope: "all" },
			{ resource: "company", action: "read", scope: "all" },
			{ resource: "contact", action: "read", scope: "all" },
			{ resource: "contact", action: "create", scope: "own" },
			{ resource: "contact", action: "update", scope: "own" },
		];
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: nicknameGrants },
		});
		const contactRequest = (
			method: "create" | "update",
			data: unknown,
			cookie?: string,
		) =>
			fetch(`${base}/api/trpc/contacts.${method}`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					...(cookie ? { cookie } : {}),
				},
				body: JSON.stringify(data),
			});
		expect(
			(
				await contactRequest("create", {
					email: "owned-nickname@fixture.invalid",
					companyId: "search-writer",
				})
			).status,
		).toBe(401);
		expect(
			(
				await contactRequest(
					"create",
					{ nickname: "Alias", companyId: "search-writer" },
					writerCookie,
				)
			).status,
		).toBe(400);
		const createdResponse = await contactRequest(
			"create",
			{
				nickname: "  Owned alias  ",
				email: "owned-nickname@fixture.invalid",
				companyId: "search-writer",
			},
			writerCookie,
		);
		expect(createdResponse.status).toBe(200);
		const createdNickname = z
			.object({
				result: z.object({
					data: z.object({
						id: z.string(),
						nickname: z.string(),
						firstName: z.string(),
					}),
				}),
			})
			.parse(await createdResponse.json()).result.data;
		expect(createdNickname.nickname).toBe("Owned alias");
		expect(createdNickname.firstName).toBe("");
		try {
			const nicknameSearch = await query(
				{ field: "CONTACT_NAME", query: "Owned alias" },
				writerCookie,
			);
			expect(nicknameSearch.status).toBe(200);
			const nicknameResult = z
				.object({
					result: z.object({
						data: z.object({
							rows: z.array(
								z.object({
									contacts: z.array(
										z.object({
											id: z.string(),
											nickname: z.string().nullable(),
										}),
									),
								}),
							),
						}),
					}),
				})
				.parse(await nicknameSearch.json()).result.data;
			expect(nicknameResult.rows[0]?.contacts).toEqual([
				{ id: createdNickname.id, nickname: "Owned alias" },
			]);
			expect(
				(
					await contactRequest(
						"update",
						{ id: createdNickname.id, data: { nickname: "" } },
						writerCookie,
					)
				).status,
			).toBe(200);
			expect(
				(
					await contactRequest(
						"update",
						{ id: createdNickname.id, data: { nickname: "" } },
						writerCookie,
					)
				).status,
			).toBe(200);
			expect(
				(
					await client.contact.findUniqueOrThrow({
						where: { id: createdNickname.id },
					})
				).nickname,
			).toBe("");
			expect(
				await client.customerHistoryEvent.count({
					where: { contactId: createdNickname.id, kind: "CONTACT_EDIT" },
				}),
			).toBe(1);
			const clearedSearch = await query(
				{ field: "CONTACT_NAME", query: "Owned alias" },
				writerCookie,
			);
			expect(
				z
					.object({
						result: z.object({ data: z.object({ total: z.number() }) }),
					})
					.parse(await clearedSearch.json()).result.data.total,
			).toBe(0);
			await client.accessRole.update({
				where: { id: "writer-role" },
				data: {
					grants: nicknameGrants.filter((grant) => grant.action !== "update"),
				},
			});
			expect(
				(
					await contactRequest(
						"update",
						{ id: createdNickname.id, data: { nickname: "Unauthorized" } },
						writerCookie,
					)
				).status,
			).toBe(403);
			expect(
				(
					await client.contact.findUniqueOrThrow({
						where: { id: createdNickname.id },
					})
				).nickname,
			).toBe("");
		} finally {
			await client.contact.delete({ where: { id: createdNickname.id } });
			await client.customerHistoryEvent.deleteMany({
				where: { contactId: createdNickname.id },
			});
			await client.accessRole.update({
				where: { id: "writer-role" },
				data: { grants: originalWriterRole.grants ?? [] },
			});
		}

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
									previousOwnerName: z.string().nullable(),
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
			).rows[0]?.previousOwnerName,
		).toBe(writer.name);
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
		expect(await client.company.count()).toBe(3);
		expect(await client.contact.count()).toBe(2);
		expect(await client.accessAudit.count()).toBe(1);
	} finally {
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
