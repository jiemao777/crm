import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { currentAccess, withAccess } from "../src/access/access-context";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";

test("public-pool list requires its own read grant and paginates only explicit public records", async () => {
	let permitted = true;
	let reads = 0;
	let optionReads = 0;
	let contactsReadable = false;
	let contactsVisible = true;
	let contactReads = 0;
	let activityReadable = false;
	let activityReads = 0;
	let mailReadable = false;
	let dynamicReads = 0;
	let mailReads = 0;
	let followWrites = 0;
	let publicCustomer = true;
	let expectedFilters: Record<string, unknown> = {};
	let expectedOrder: unknown = [{ poolEnteredAt: "desc" }, { id: "asc" }];
	const tx = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({ disabledAt: null }),
			findMany: async (args: unknown) => {
				expect(args).toEqual({
					where: { id: { in: ["previous"] } },
					select: { id: true, name: true },
				});
				return [{ id: "previous", name: "原跟进人" }];
			},
		},
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: {
			findUnique: async () => ({ roleIds: ["role"], teamIds: [] }),
		},
		accessRole: {
			findMany: async () => [
				{
					id: "role",
					name: "role",
					grants: [
						...(mailReadable
							? [{ resource: "mail", action: "read", scope: "own" }]
							: []),
						...(activityReadable
							? [{ resource: "followup", action: "read", scope: "all" }]
							: []),
						...(contactsReadable
							? [{ resource: "contact", action: "read", scope: "all" }]
							: []),
						{ resource: "company", action: "read", scope: "all" },
						...(permitted
							? [{ resource: "customer_pool", action: "read", scope: "all" }]
							: []),
					],
				},
			],
		},
		company: {
			findFirst: async (args: unknown) => {
				expect(args).toEqual({
					where: { id: "public", poolState: "PUBLIC" },
					select: { id: true },
				});
				return publicCustomer ? { id: "public" } : null;
			},
			groupBy: async (args: unknown) => {
				optionReads += 1;
				expect(args).toHaveProperty("where", {
					poolState: "PUBLIC",
					countryCode: { not: null },
				});
				return [
					{ countryCode: "CN", country: "中国" },
					{ countryCode: "CN", country: "China" },
					{ countryCode: "US", country: null },
					{ countryCode: "bad", country: "invalid" },
				];
			},
			findMany: async (args: {
				where: unknown;
				skip: number;
				take: number;
				select: unknown;
				orderBy: unknown;
			}) => {
				if (
					args.select &&
					typeof args.select === "object" &&
					"activities" in args.select
				) {
					expect(args.where).toEqual({
						id: { in: ["public"] },
						poolState: "PUBLIC",
					});
					expect(args.select).toHaveProperty("activities.take", 1);
					expect(args.select).toHaveProperty(
						"activities.where.emailThreadId",
						null,
					);
					return [
						{
							id: "public",
							activities: [
								{
									id: "note",
									subject: "联系测试",
									body: "隐藏完整正文",
									createdAt: new Date("2026-10-08T11:00:00Z"),
								},
							],
						},
					];
				}
				reads += 1;
				expect(args.where).toEqual({
					...expectedFilters,
					poolState: "PUBLIC",
					name: { contains: "test", mode: "insensitive" },
				});
				expect(args.skip).toBe(20);
				expect(args.take).toBe(20);
				expect(args.orderBy).toEqual(expectedOrder);
				expect(args.select).not.toHaveProperty("contacts");
				expect(args.select).not.toHaveProperty("deals");
				expect(args.select).toHaveProperty("customerTags.where.tag.is", {
					OR: [
						{ scope: "COMPANY", ownerId: null },
						{ scope: "PRIVATE", ownerId: "actor" },
					],
				});
				return [
					{
						id: "public",
						name: "test",
						poolEnteredAt: new Date("2026-10-09T00:00:00Z"),
						poolVersion: 1,
						poolPreviousOwnerId: "previous",
						primaryContactId: "main-contact",
						customerFollows: [{ userId: "actor" }],
						customerTags: [
							{
								tag: {
									id: "tag",
									name: "公海公司标签",
									color: "#0A6AFF",
									scope: "COMPANY",
								},
							},
						],
					},
				];
			},
			count: async (args: { where: unknown }) => {
				reads += 1;
				expect(args.where).toEqual({
					...expectedFilters,
					poolState: "PUBLIC",
					name: { contains: "test", mode: "insensitive" },
				});
				return 21;
			},
		},
		customerPoolSettings: {
			findUnique: async () => ({ showContactsInPool: contactsVisible }),
		},
		customerActivitySettings: {
			findUnique: async () => ({ nonFollowerMail: true }),
		},
		customerFollow: {
			createMany: async (args: unknown) => {
				followWrites += 1;
				expect(args).toEqual({
					data: [{ companyId: "public", userId: "actor" }],
					skipDuplicates: true,
				});
			},
			deleteMany: async (args: unknown) => {
				followWrites += 1;
				expect(args).toEqual({
					where: { companyId: "public", userId: "actor" },
				});
			},
		},
		activity: {
			groupBy: async (args: { where: { AND: Record<string, unknown>[] } }) => {
				activityReads += 1;
				expect(args.where.AND[1]).toHaveProperty("companyId", {
					in: ["public"],
				});
				expect(args.where.AND[1]).toHaveProperty(
					"company.is.poolState",
					"PUBLIC",
				);
				expect(currentAccess()?.scopes.Activity).toEqual(args.where.AND[1]);
				return activityReads % 2 === 1
					? [
							{
								companyId: "public",
								_max: { occurredAt: new Date("2026-10-08T10:00:00Z") },
							},
						]
					: [];
			},
		},
		emailMessage: {
			groupBy: async (args: unknown) => {
				mailReads += 1;
				expect(args).toHaveProperty("where.thread.companyId", {
					in: ["public"],
				});
				expect(args).toHaveProperty("where.AND");
				expect(args).toHaveProperty("where.deletedAt", null);
				return [
					{
						threadId: "thread",
						_max: { sentAt: new Date("2026-10-08T12:00:00Z") },
					},
				];
			},
			findFirst: async (args: unknown) => {
				dynamicReads += 1;
				expect(args).toHaveProperty("where.thread", {
					companyId: "public",
					company: { is: { poolState: "PUBLIC" } },
				});
				expect(args).toHaveProperty("where.deletedAt", null);
				expect(args).toHaveProperty("where.AND");
				expect(args).toHaveProperty("select", {
					id: true,
					subject: true,
					sentAt: true,
				});
				return {
					id: "message",
					subject: "邮件主题",
					sentAt: new Date("2026-10-08T12:00:00Z"),
				};
			},
		},
		emailThread: {
			findMany: async () => [{ id: "thread", companyId: "public" }],
		},
		contact: {
			findMany: async (args: {
				where: Record<string, unknown>;
				select: unknown;
			}) => {
				contactReads += 1;
				expect(args.where).toEqual({
					id: { in: ["main-contact"] },
					company: { is: { poolState: "PUBLIC", id: { in: ["public"] } } },
				});
				expect(args.select).toEqual({
					id: true,
					firstName: true,
					lastName: true,
					nickname: true,
					companyId: true,
				});
				expect(currentAccess()?.scopes.Contact).toEqual(args.where);
				return [
					{
						id: "main-contact",
						firstName: "主要",
						lastName: "联系人",
						nickname: "公海昵称",
						companyId: "public",
					},
				];
			},
		},
		customerStage: {
			findMany: async (args: unknown) => {
				optionReads += 1;
				expect(args).toHaveProperty("select", {
					id: true,
					name: true,
					color: true,
				});
				return [{ id: "stage", name: "供应商", color: "#0A6AFF" }];
			},
		},
	};
	const db = {
		$transaction: async (operation: (db: typeof tx) => Promise<unknown>) =>
			operation(tx),
	} as unknown as Db;
	const router = new CustomerPoolRouter(db);
	const ctx = { user: { id: "actor" } } as never;
	const input = { q: "test", page: 2, pageSize: 20 };
	await expect(
		router.list(ctx, { ...input, contactWindow: "last7days" }),
	).rejects.toBeInstanceOf(ForbiddenException);
	await expect(
		router.list(ctx, { ...input, contactWindow: "inquiries7days" }),
	).rejects.toBeInstanceOf(ForbiddenException);
	expect(reads).toBe(0);
	const result = await router.list(ctx, input);
	expect(result.rows[0]?.poolEnteredAt).toBe("2026-10-09T00:00:00.000Z");
	expect(result.rows[0]?.previousOwner).toEqual({
		id: "previous",
		name: "原跟进人",
	});
	expect(result.rows[0]?.tags[0]?.name).toBe("公海公司标签");
	expect(result.rows[0]?.followed).toBe(true);
	expect(result.rows[0]).not.toHaveProperty("customerFollows");
	expect(result.rows[0]?.primaryContact).toBeNull();
	expect(result.rows[0]?.lastContactAt).toBeNull();
	expect(result.rows[0]?.latestFollowup).toBeNull();
	expect(result.rows[0]?.latestDynamic).toBeNull();
	expect(dynamicReads).toBe(0);
	expect(activityReads).toBe(0);
	expect(result.rows[0]).not.toHaveProperty("primaryContactId");
	expect(result.rows[0]).not.toHaveProperty("customerTags");
	const accessContext = await new AccessService(
		tx as unknown as Db,
	).requestContext("actor", "customerPool.list", false);
	expect(accessContext?.scopes.Company).toEqual({ poolState: "PUBLIC" });
	for (const model of ["Contact", "Deal", "Activity"])
		expect(accessContext?.scopes[model]).toEqual({ id: { in: [] } });
	for (const model of ["Company", "Contact", "Deal", "Activity"])
		expect(accessContext?.writeScopes?.[model]).toEqual({ id: { in: [] } });
	expect(reads).toBe(2);
	expectedFilters = { countryCode: "CN", customerStageId: null };
	expectedOrder = [{ name: "asc" }, { id: "asc" }];
	await router.list(ctx, {
		...input,
		countryCode: "CN",
		stageId: null,
		sort: "name",
		direction: "asc",
	});
	expect(reads).toBe(4);
	expect(await router.filterOptions(ctx)).toEqual({
		stages: [{ id: "stage", name: "供应商", color: "#0A6AFF" }],
		countries: [
			{ code: "CN", name: "中国" },
			{ code: "US", name: "US" },
		],
	});
	expect(optionReads).toBe(2);
	contactsReadable = true;
	const visible = await withAccess(accessContext!, () =>
		router.list(ctx, {
			...input,
			countryCode: "CN",
			stageId: null,
			sort: "name",
			direction: "asc",
		}),
	);
	expect(visible.rows[0]?.primaryContact).toEqual({
		id: "main-contact",
		firstName: "主要",
		lastName: "联系人",
		nickname: "公海昵称",
	});
	expect(contactReads).toBe(1);
	activityReadable = true;
	const contacted = await withAccess(accessContext!, () =>
		router.list(ctx, {
			...input,
			countryCode: "CN",
			stageId: null,
			sort: "name",
			direction: "asc",
		}),
	);
	expect(contacted.rows[0]?.lastContactAt).toBe("2026-10-08T10:00:00.000Z");
	expect(contacted.rows[0]?.latestFollowup).toEqual({
		id: "note",
		text: "联系测试",
		createdAt: "2026-10-08T11:00:00.000Z",
	});
	expect(activityReads).toBe(2);
	expect(mailReads).toBe(0);
	expect(accessContext?.scopes.Activity).toEqual({ id: { in: [] } });
	activityReadable = false;
	expect(accessContext?.scopes.Contact).toEqual({ id: { in: [] } });
	contactsVisible = false;
	const hidden = await router.list(ctx, {
		...input,
		countryCode: "CN",
		stageId: null,
		sort: "name",
		direction: "asc",
	});
	expect(hidden.rows[0]?.primaryContact).toBeNull();
	expect(contactReads).toBe(2);
	expect(hidden.rows[0]?.lastContactAt).toBeNull();
	expect(activityReads).toBe(2);
	mailReadable = true;
	const dynamic = await router.list(ctx, {
		...input,
		countryCode: "CN",
		stageId: null,
		sort: "name",
		direction: "asc",
	});
	expect(dynamic.rows[0]?.latestDynamic).toEqual({
		id: "message",
		subject: "邮件主题",
		sentAt: "2026-10-08T12:00:00.000Z",
	});
	expect(dynamicReads).toBe(1);
	expect(dynamic.rows[0]?.lastContactAt).toBe("2026-10-08T12:00:00.000Z");
	expect(dynamic.rows[0]?.latestFollowup).toBeNull();
	expect(activityReads).toBe(2);
	expect(mailReads).toBe(1);
	mailReadable = false;
	expectedFilters = {
		countryCode: "CN",
		customerStageId: null,
		customerFollows: { some: { userId: "actor" } },
	};
	await router.list(ctx, {
		...input,
		scope: "followed",
		countryCode: "CN",
		stageId: null,
		sort: "name",
		direction: "asc",
	});
	expectedFilters = { ...expectedFilters, poolEntryMethod: null };
	await router.list(ctx, {
		...input,
		scope: "followed",
		entryMethod: null,
		countryCode: "CN",
		stageId: null,
		sort: "name",
		direction: "asc",
	});
	const followContext = await new AccessService(
		tx as unknown as Db,
	).requestContext("actor", "customerPool.setFollow", true);
	expect(followContext?.writeScopes?.CustomerFollow).toEqual({
		userId: "actor",
		company: { is: { poolState: "PUBLIC" } },
	});
	expect(followContext?.writeScopes?.Company).toEqual({ id: { in: [] } });
	await router.setFollow(ctx, { companyId: "public", followed: true });
	await router.setFollow(ctx, { companyId: "public", followed: false });
	expect(followWrites).toBe(2);
	publicCustomer = false;
	await expect(
		router.setFollow(ctx, { companyId: "public", followed: true }),
	).rejects.toThrow("公海客户不存在");
	expect(followWrites).toBe(2);
	permitted = false;
	await expect(
		router.setFollow(ctx, { companyId: "public", followed: true }),
	).rejects.toBeInstanceOf(ForbiddenException);
	expect(followWrites).toBe(2);
	await expect(router.list(ctx, input)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	expect(reads).toBe(16);
	await expect(router.filterOptions(ctx)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	expect(optionReads).toBe(2);
});
