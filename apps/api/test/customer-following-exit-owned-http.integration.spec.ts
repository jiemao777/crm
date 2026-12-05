import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { z } from "zod";
import { AccessService } from "../src/access/access.service";
import { accessDatabase } from "../src/access/access-database";
import { AgentQueueService } from "../src/agent/agent-queue.service";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { AiExtractService } from "../src/agent/ai-extract.service";
import { CompaniesService } from "../src/companies/companies.service";
import { CustomerFollowingMembersService } from "../src/companies/customer-following-members.service";
import { CustomerPoolOrganizationsRouter } from "../src/companies/customer-pool-organizations.router";
import { CustomerPoolOrganizationsService } from "../src/companies/customer-pool-organizations.service";
import { FaviconService } from "../src/companies/favicon.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { DATABASE } from "../src/database/database.constants";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";
import { customerScheduleHttpProviders } from "./support/customer-schedules-http";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(database.pathname)
)
	throw Error("Owned following HTTP database required");

test("owned HTTP verifies following permissions and authenticated exit replay", async () => {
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
		data: {
			id: actor,
			name: "Owned following customer",
			ownerId: actor,
			followingMembers: { create: { userId: actor } },
		},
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
			...customerScheduleHttpProviders.filter(
				(provider) =>
					!(
						typeof provider === "object" &&
						(provider.provide === CustomerFollowingMembersService ||
							provider.provide === CompaniesService)
					),
			),
			CustomerFollowingMembersService,
			CompaniesService,
			CustomerPoolOrganizationsRouter,
			CustomerPoolOrganizationsService,
			...[
				AgentTriggerService,
				AgentQueueService,
				AiExtractService,
				FaviconService,
				ActivityStampService,
			].map((provide) => ({ provide, useValue: {} })),
			TrpcContext,
			AuthMiddleware,
			DomainErrorMiddleware,
			AccessService,
			{ provide: DATABASE, useValue: accessDatabase(db) },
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
		await verifyFollowingHttp(await app.getUrl(), cookie, actor);
	} finally {
		await app.close();
	}
});

async function verifyFollowingHttp(
	base: string,
	cookie: string,
	actor: string,
) {
	const rpc = async (
		name: string,
		input: unknown,
		mutation = false,
		authenticated = true,
		alias = "companies",
	) => {
		const endpoint = `${base}/api/trpc/${alias}.${name}?batch=1`;
		const payload = JSON.stringify({ "0": input });
		const response = await fetch(
			mutation ? endpoint : `${endpoint}&input=${encodeURIComponent(payload)}`,
			{
				method: mutation ? "POST" : "GET",
				headers: {
					"content-type": "application/json",
					...(authenticated ? { cookie } : {}),
				},
				...(mutation ? { body: payload } : {}),
			},
		);
		const body = z
			.array(
				z
					.object({
						result: z.object({ data: z.unknown() }).optional(),
						error: z.unknown().optional(),
					})
					.loose(),
			)
			.parse(await response.json());
		if (response.status >= 500)
			throw Error(
				z
					.object({ error: z.object({ message: z.string() }).loose() })
					.loose()
					.parse(body[0]).error.message,
			);
		return {
			status: response.status,
			data: body[0]?.result?.data,
			error: body[0]?.error,
		};
	};
	const poolRpc = (
		name: string,
		input: unknown,
		mutation = false,
		authenticated = true,
	) => rpc(name, input, mutation, authenticated, "customerPoolOrganizations");
	expect((await poolRpc("settings", {}, false, false)).status).toBe(401);
	expect((await poolRpc("ownershipCheck", {}, false, false)).status).toBe(401);
	expect((await poolRpc("ownershipReviews", {}, false, false)).status).toBe(
		401,
	);
	expect(
		(await poolRpc("ownershipRebuild", { settingsVersion: 1 }, true, false))
			.status,
	).toBe(401);
	expect(
		(await poolRpc("ownershipCancel", { settingsVersion: 1 }, true, false))
			.status,
	).toBe(401);
	expect((await poolRpc("settings", {})).status).toBe(403);
	expect((await poolRpc("ownershipCheck", {})).status).toBe(403);
	await db.accessRole.update({
		where: { id: actor },
		data: { grants: [{ resource: "settings", action: "read", scope: "all" }] },
	});
	expect((await poolRpc("settings", {})).status).toBe(200);
	expect(
		(await poolRpc("ownershipRebuild", { settingsVersion: 1 }, true)).status,
	).toBe(403);
	expect(
		(
			await poolRpc(
				"create",
				{ name: "Denied pool", userIds: [actor], settingsVersion: 0 },
				true,
			)
		).status,
	).toBe(403);
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: [
				{ resource: "settings", action: "read", scope: "all" },
				{ resource: "settings", action: "manage", scope: "all" },
			],
		},
	});
	expect(
		(
			await poolRpc(
				"create",
				{
					name: "Forged pool",
					userIds: [actor],
					settingsVersion: 0,
					userId: actor,
				},
				true,
			)
		).status,
	).toBe(400);
	const createdPool = await poolRpc(
		"create",
		{ name: "Owned HTTP pool", userIds: [actor], settingsVersion: 0 },
		true,
	);
	expect(createdPool.status).toBe(200);
	const poolData = z
		.object({
			group: z.object({ id: z.string(), version: z.number() }),
			settingsVersion: z.number(),
		})
		.parse(createdPool.data);
	expect(poolData.settingsVersion).toBe(1);
	expect(
		await db.customerPoolGroupMember.count({
			where: { groupId: poolData.group.id, userId: actor },
		}),
	).toBe(1);
	await db.company.update({
		where: { id: actor },
		data: { poolGroupId: poolData.group.id },
	});
	expect((await rpc("duplicates", {})).status).toBe(403);
	const countedPools = await poolRpc("settings", {});
	expect(countedPools.status).toBe(200);
	expect(
		z
			.object({
				groups: z.array(
					z.object({
						id: z.string(),
						_count: z.object({ companies: z.number() }),
					}),
				),
			})
			.parse(countedPools.data)
			.groups.find((group) => group.id === poolData.group.id)?._count.companies,
	).toBe(1);
	expect(
		(
			await poolRpc(
				"save",
				{
					id: poolData.group.id,
					version: 1,
					settingsVersion: 1,
					name: "Owned HTTP pool",
					userIds: [],
				},
				true,
			)
		).status,
	).toBe(409);
	expect(
		(
			await poolRpc(
				"create",
				{ name: "Stale pool", userIds: [], settingsVersion: 0 },
				true,
			)
		).status,
	).toBe(409);
	expect(
		(
			await poolRpc(
				"configure",
				{ enabled: true, defaultGroupId: poolData.group.id, version: 1 },
				true,
			)
		).status,
	).toBe(200);
	const ownershipInspection = await poolRpc("ownershipCheck", {});
	expect(ownershipInspection.status).toBe(200);
	expect(ownershipInspection.data).toMatchObject({
		enabled: true,
		settingsVersion: 2,
		checked: 1,
		ready: 1,
		assignable: 0,
		review: 0,
		reasons: [],
	});
	expect(await db.customerPoolOwnershipReview.count()).toBe(0);
	expect(
		(
			await poolRpc(
				"ownershipRebuild",
				{ settingsVersion: 2, actorId: actor },
				true,
			)
		).status,
	).toBe(400);
	await db.company.update({
		where: { id: actor },
		data: { poolGroupId: null },
	});
	const rebuilt = await poolRpc(
		"ownershipRebuild",
		{ settingsVersion: 2 },
		true,
	);
	expect(rebuilt.status).toBe(200);
	expect(rebuilt.data).toMatchObject({
		settingsVersion: 3,
		assigned: 1,
		review: 0,
	});
	expect(await db.company.findUnique({ where: { id: actor } })).toMatchObject({
		poolGroupId: poolData.group.id,
	});
	expect(
		await db.customerPoolOrganizationSettings.findUnique({
			where: { id: WORKSPACE_ID },
		}),
	).toMatchObject({
		activeDuplicateScope: "COMPANY",
		requestedDuplicateScope: "POOL_GROUP",
		version: 3,
	});
	expect((await rpc("duplicates", {})).status).toBe(403);
	expect(
		(await poolRpc("ownershipRebuild", { settingsVersion: 2 }, true)).status,
	).toBe(409);
	expect(
		(await poolRpc("ownershipCancel", { settingsVersion: 3 }, true)).status,
	).toBe(200);
	expect(
		await db.customerPoolOrganizationSettings.findUnique({
			where: { id: WORKSPACE_ID },
		}),
	).toMatchObject({
		activeDuplicateScope: "COMPANY",
		requestedDuplicateScope: null,
		version: 4,
	});
	const reviewPool = await poolRpc(
		"create",
		{ name: "Owned review pool", userIds: [], settingsVersion: 4 },
		true,
	);
	expect(reviewPool.status).toBe(200);
	const reviewGroup = z
		.object({ group: z.object({ id: z.string() }) })
		.parse(reviewPool.data).group;
	await db.company.update({
		where: { id: actor },
		data: { poolGroupId: reviewGroup.id },
	});
	expect(
		(await poolRpc("ownershipRebuild", { settingsVersion: 5 }, true)).status,
	).toBe(200);
	const invisibleReviews = await poolRpc("ownershipReviews", {});
	expect(invisibleReviews.status).toBe(200);
	expect(invisibleReviews.data).toMatchObject({ total: 0, items: [] });
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: [
				{ resource: "settings", action: "read", scope: "all" },
				{ resource: "settings", action: "manage", scope: "all" },
				{ resource: "company", action: "read", scope: "own" },
			],
		},
	});
	const visibleReviews = await poolRpc("ownershipReviews", {});
	expect(visibleReviews.status).toBe(200);
	const reviewRows = z
		.object({
			settingsVersion: z.number(),
			total: z.number(),
			items: z.array(
				z.object({
					companyId: z.string(),
					reviewVersion: z.number(),
					companyUpdatedAt: z.string(),
					poolVersion: z.number(),
					followingVersion: z.number(),
					canChangeGroup: z.boolean(),
				}),
			),
		})
		.parse(visibleReviews.data);
	expect(reviewRows.total).toBe(1);
	const reviewRow = reviewRows.items[0];
	if (!reviewRow) throw Error("Owned HTTP review required");
	expect(reviewRow.canChangeGroup).toBe(false);
	const resolution = {
		companyId: reviewRow.companyId,
		reviewVersion: reviewRow.reviewVersion,
		companyUpdatedAt: reviewRow.companyUpdatedAt,
		poolVersion: reviewRow.poolVersion,
		followingVersion: reviewRow.followingVersion,
		settingsVersion: reviewRows.settingsVersion,
		action: "SET_GROUP",
		groupId: poolData.group.id,
	};
	expect(
		(await poolRpc("ownershipResolve", resolution, true, false)).status,
	).toBe(401);
	expect((await poolRpc("ownershipResolve", resolution, true)).status).toBe(
		404,
	);
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: [
				{ resource: "settings", action: "read", scope: "all" },
				{ resource: "settings", action: "manage", scope: "all" },
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "update", scope: "own" },
			],
		},
	});
	expect(
		(await poolRpc("ownershipResolve", { ...resolution, actorId: actor }, true))
			.status,
	).toBe(400);
	expect(
		(
			await poolRpc(
				"ownershipResolve",
				{ ...resolution, reviewVersion: 99 },
				true,
			)
		).status,
	).toBe(409);
	const resolved = await poolRpc("ownershipResolve", resolution, true);
	expect(resolved.status).toBe(200);
	expect(resolved.data).toMatchObject({ settingsVersion: 7, reviewVersion: 2 });
	expect(
		await db.customerPoolOwnershipReview.findUnique({
			where: { companyId: actor },
		}),
	).toMatchObject({ status: "RESOLVED", resolvedById: actor });
	expect((await poolRpc("ownershipReviews", {})).data).toMatchObject({
		total: 0,
		items: [],
	});
	expect(
		(await poolRpc("ownershipCancel", { settingsVersion: 7 }, true)).status,
	).toBe(200);
	expect(
		await db.customerPoolOrganizationSettings.findUnique({
			where: { id: WORKSPACE_ID },
		}),
	).toMatchObject({
		activeDuplicateScope: "COMPANY",
		requestedDuplicateScope: null,
		version: 8,
	});
	expect(
		(
			await poolRpc(
				"delete",
				{ id: poolData.group.id, version: 1, settingsVersion: 2 },
				true,
			)
		).status,
	).toBe(409);
	await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
	expect((await poolRpc("ownershipReviews", {})).status).toBe(403);
	expect(
		(
			await poolRpc(
				"ownershipResolve",
				{ ...resolution, settingsVersion: 8 },
				true,
			)
		).status,
	).toBe(403);
	expect(
		(await poolRpc("ownershipRebuild", { settingsVersion: 4 }, true)).status,
	).toBe(403);
	expect(
		(await poolRpc("ownershipCancel", { settingsVersion: 4 }, true)).status,
	).toBe(403);
	expect(
		(
			await poolRpc(
				"save",
				{
					id: poolData.group.id,
					version: 1,
					settingsVersion: 2,
					name: "Revoked pool",
					userIds: [],
				},
				true,
			)
		).status,
	).toBe(403);
	expect(
		(
			await db.customerPoolGroup.findUniqueOrThrow({
				where: { id: poolData.group.id },
			})
		).name,
	).toBe("Owned HTTP pool");
	await db.customerPoolOrganizationSettings.delete({
		where: { id: WORKSPACE_ID },
	});
	await db.company.update({
		where: { id: actor },
		data: { poolGroupId: null },
	});
	await db.customerPoolGroup.delete({ where: { id: poolData.group.id } });
	await db.customerPoolGroup.delete({ where: { id: reviewGroup.id } });
	await db.accessAudit.deleteMany({
		where: { actorId: actor, action: { startsWith: "customer_pool_" } },
	});
	const input = { companyId: actor, version: 0, requestId: randomUUID() };
	expect((await rpc("cancelFollowing", input, true, false)).status).toBe(401);
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "update", scope: "own" },
			],
		},
	});
	expect((await rpc("followingMembersList", { id: actor })).status).toBe(200);
	expect((await rpc("cancelFollowing", input, true)).status).toBe(403);
	const mergeKeep = await db.company.create({
		data: { name: "Owned HTTP merge main", ownerId: actor },
	});
	const mergeSources = await Promise.all(
		["first", "last"].map((industry) =>
			db.company.create({
				data: {
					name: `Owned HTTP merge ${industry}`,
					ownerId: actor,
					industry,
				},
			}),
		),
	);
	const mergeIds = mergeSources.map((record) => record.id);
	const firstMergeId = mergeIds[0];
	if (!firstMergeId) throw Error("First merge source required");
	const mergeContact = await db.contact.create({
		data: {
			firstName: "Owned HTTP merge contact",
			companyId: mergeIds[0],
			ownerId: actor,
		},
	});
	const mergeDeal = await db.deal.create({
		data: {
			name: "Owned merge inquiry",
			companyId: firstMergeId,
			ownerId: actor,
		},
	});
	const mergeActivity = await db.activity.create({
		data: { type: "NOTE", companyId: mergeIds[0], createdById: actor },
	});
	const mergeThread = await db.emailThread.create({
		data: {
			rootMessageId: randomUUID(),
			companyId: mergeIds[0],
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	const mergeCalendar = await db.calendarEvent.create({
		data: {
			iCalUid: randomUUID(),
			originalStartTime: new Date(),
			startsAt: new Date(),
			endsAt: new Date(Date.now() + 3600000),
			status: "confirmed",
			companyId: mergeIds[0],
		},
	});
	const mergeConversation = await db.agentConversation.create({
		data: {
			companyId: mergeIds[0],
			userId: actor,
			sessionId: randomUUID(),
		},
	});
	const batchInput = {
		keepId: mergeKeep.id,
		mergeIds,
		expected: [mergeKeep, ...mergeSources].map((record) => ({
			companyId: record.id,
			updatedAt: record.updatedAt,
		})),
		fields: [{ field: "industry", sourceId: mergeIds[1] }],
	};
	expect(
		(
			await rpc(
				"mergeBatchPreview",
				{ keepId: mergeKeep.id, mergeIds },
				false,
				false,
			)
		).status,
	).toBe(401);
	expect(
		(await rpc("mergeBatchPreview", { keepId: mergeKeep.id, mergeIds })).status,
	).toBe(403);
	expect((await rpc("mergeBatch", batchInput, true)).status).toBe(403);
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "merge", scope: "own" },
			],
		},
	});
	const preview = await rpc("mergeBatchPreview", {
		keepId: mergeKeep.id,
		mergeIds,
	});
	if (preview.status !== 200)
		throw Error(
			z.object({ message: z.string() }).loose().parse(preview.error).message,
		);
	expect(preview.status).toBe(200);
	const previewData = z
		.object({
			companies: z.array(z.object({ id: z.string(), name: z.string() })),
			expected: z.array(
				z.object({ companyId: z.string(), updatedAt: z.coerce.date() }),
			),
			fields: z.array(
				z.object({
					field: z.string(),
					defaultSourceId: z.string(),
					values: z.array(
						z.object({ companyId: z.string(), value: z.string().nullable() }),
					),
				}),
			),
		})
		.parse(preview.data);
	expect(previewData.companies.map((record) => record.id)).toEqual([
		mergeKeep.id,
		...mergeIds,
	]);
	expect(previewData.expected).toHaveLength(3);
	expect(
		previewData.fields
			.find((entry) => entry.field === "industry")
			?.values.map((entry) => entry.value),
	).toEqual([null, "first", "last"]);
	expect(
		(await rpc("mergeBatch", { ...batchInput, userId: actor }, true)).status,
	).toBe(400);
	expect(
		(
			await rpc(
				"mergeBatch",
				{
					...batchInput,
					expected: batchInput.expected.map((record) => ({
						...record,
						updatedAt: new Date(0),
					})),
				},
				true,
			)
		).status,
	).toBe(409);
	expect(
		await db.company.count({
			where: { id: { in: [mergeKeep.id, ...mergeIds] } },
		}),
	).toBe(3);
	await db.accessRole.update({
		where: { id: actor },
		data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
	});
	expect((await rpc("mergeBatch", batchInput, true)).status).toBe(403);
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "merge", scope: "own" },
			],
		},
	});
	const merged = await rpc(
		"mergeBatch",
		{ ...batchInput, expected: previewData.expected },
		true,
	);
	expect(merged.status).toBe(200);
	expect(
		(await db.contact.findUniqueOrThrow({ where: { id: mergeContact.id } }))
			.companyId,
	).toBe(mergeKeep.id);
	await db.contact.delete({ where: { id: mergeContact.id } });
	expect(
		(await db.deal.findUniqueOrThrow({ where: { id: mergeDeal.id } }))
			.companyId,
	).toBe(mergeKeep.id);
	expect(
		(await db.activity.findUniqueOrThrow({ where: { id: mergeActivity.id } }))
			.companyId,
	).toBe(mergeKeep.id);
	expect(
		(await db.emailThread.findUniqueOrThrow({ where: { id: mergeThread.id } }))
			.companyId,
	).toBe(mergeKeep.id);
	expect(
		(
			await db.calendarEvent.findUniqueOrThrow({
				where: { id: mergeCalendar.id },
			})
		).companyId,
	).toBe(mergeKeep.id);
	expect(
		(
			await db.agentConversation.findUniqueOrThrow({
				where: { id: mergeConversation.id },
			})
		).companyId,
	).toBe(mergeKeep.id);
	await db.emailThread.delete({ where: { id: mergeThread.id } });
	await db.calendarEvent.delete({ where: { id: mergeCalendar.id } });
	expect(merged.data).toMatchObject({
		id: mergeKeep.id,
		merged: mergeSources.map((record) => ({
			id: record.id,
			name: record.name,
		})),
	});
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: mergeKeep.id } }))
			.industry,
	).toBe("last");
	expect(await db.company.count({ where: { id: { in: mergeIds } } })).toBe(0);
	expect(
		await db.accessAudit.count({
			where: { targetId: mergeKeep.id, action: "customer.merge" },
		}),
	).toBe(2);
	await db.company.delete({ where: { id: mergeKeep.id } });
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "update", scope: "own" },
			],
		},
	});
	const target = `${actor}-shared-target`;
	await db.user.create({
		data: {
			id: target,
			name: "Owned share target",
			email: `${target}@example.test`,
		},
	});
	await db.member.create({
		data: {
			id: target,
			userId: target,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.company.update({
		where: { id: actor },
		data: { customerType: "CUSTOMER" },
	});
	const shareInput = {
		...input,
		requestId: randomUUID(),
		targetUserId: target,
	};
	expect((await rpc("shareFollowingMember", shareInput, true)).status).toBe(
		403,
	);
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "share", scope: "own" },
			],
		},
	});
	const availableTargets = await rpc("followingShareTargets", {
		companyId: actor,
		q: "Owned share",
	});
	expect(availableTargets.status).toBe(200);
	expect(availableTargets.data).toEqual([
		{ id: target, name: "Owned share target" },
	]);
	await db.user.update({
		where: { id: target },
		data: { disabledAt: new Date() },
	});
	expect(
		(await rpc("followingShareTargets", { companyId: actor, q: "Owned share" }))
			.data,
	).toEqual([]);
	await db.user.update({ where: { id: target }, data: { disabledAt: null } });
	const shareResponse = await rpc("shareFollowingMember", shareInput, true);
	const targetResponse = await rpc("followingShareTargets", {
		companyId: actor,
		q: "Owned share",
	});
	expect(targetResponse.status).toBe(200);
	expect(targetResponse.data).toEqual([]);
	expect(
		(await rpc("shareFollowingMember", { ...shareInput, userId: actor }, true))
			.status,
	).toBe(400);
	expect(shareResponse.status).toBe(200);
	expect(shareResponse.data).toMatchObject({
		added: true,
		followingVersion: 1,
		targetUserId: target,
	});
	expect(await rpc("shareFollowingMember", shareInput, true)).toEqual(
		shareResponse,
	);
	expect(await db.customerFollower.count({ where: { companyId: actor } })).toBe(
		2,
	);
	await db.accessRole.update({
		where: { id: actor },
		data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
	});
	expect(
		(await rpc("followingShareTargets", { companyId: actor })).status,
	).toBe(403);
	expect((await rpc("shareFollowingMember", shareInput, true)).status).toBe(
		403,
	);
	await db.customerFollower.delete({
		where: { companyId_userId: { companyId: actor, userId: target } },
	});
	await db.company.update({
		where: { id: actor },
		data: { followingVersion: 0 },
	});
	await db.accessAudit.deleteMany({
		where: { targetId: actor, action: "customer.following.share" },
	});
	expect(await db.customerFollower.count({ where: { companyId: actor } })).toBe(
		1,
	);
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "cancel_following", scope: "own" },
			],
		},
	});
	expect((await rpc("removeFollowingMember", input, true)).status).toBe(403);
	await db.customerRecycleEntry.create({
		data: { companyId: actor, deletedById: actor },
	});
	expect((await rpc("followingMembersList", { id: actor })).status).toBe(403);
	expect((await rpc("cancelFollowing", input, true)).status).toBe(403);
	expect(await db.customerFollower.count({ where: { companyId: actor } })).toBe(
		1,
	);
	expect(await db.accessAudit.count({ where: { targetId: actor } })).toBe(0);
	await db.customerRecycleEntry.delete({ where: { companyId: actor } });
	expect((await rpc("followingMembersList", { id: actor })).status).toBe(200);
	await db.customerPoolSettings.create({
		data: {
			id: WORKSPACE_ID,
			cooldownEnabled: false,
			showHistoricalDealsAfterClaim: false,
			showContactsInPool: true,
			releaseReasonRequired: true,
			hideDisabledWhitelistMembers: false,
			timezone: "Asia/Shanghai",
		},
	});
	const result = await rpc("cancelFollowing", input, true);
	expect(result.status).toBe(200);
	expect(result.data).toMatchObject({
		companyId: actor,
		remaining: 0,
		followingVersion: 1,
		poolState: "PUBLIC",
		ownerId: null,
	});
	expect(await rpc("cancelFollowing", input, true)).toEqual(result);
	expect((await rpc("followingMembersList", { id: actor })).status).toBe(403);
	expect(await db.customerFollower.count({ where: { companyId: actor } })).toBe(
		0,
	);
	expect(
		await db.customerPoolEvent.count({ where: { companyId: actor } }),
	).toBe(1);
	expect(await db.accessAudit.count({ where: { targetId: actor } })).toBe(1);
	await db.accessRole.update({
		where: { id: actor },
		data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
	});
	expect((await rpc("cancelFollowing", input, true)).status).toBe(403);
}
