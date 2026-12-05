import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { recordAccessScope, recordActionAllowed } from "@crm/db/access-runtime";
import {
	assertCustomerCapacityAvailable,
	CustomerCapacityExceededError,
	customerCapacityUsage,
} from "@crm/db/customer-capacity";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { companyCreateInput } from "../src/companies/companies.contracts";
import { CompaniesService } from "../src/companies/companies.service";
import { companyListScope } from "../src/companies/company-list-scope";

test("business followers participate in scoped customer access without gaining other actions", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned test database required");
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { PrismaPg } = require("@prisma/adapter-pg");
	const log: Prisma.LogDefinition[] = [];
	const raw = new PrismaClient({
		log,
		adapter: new PrismaPg({ connectionString: address.toString() }),
	});
	try {
		await raw.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned follower access",
				slug: "owned-followers",
				createdAt: new Date(),
			},
		});
		await raw.accessTeam.create({
			data: { id: "department", name: "Department" },
		});
		await raw.accessTeam.create({
			data: { id: "child", name: "Child", parentId: "department" },
		});
		await raw.accessTeam.create({ data: { id: "sibling", name: "Sibling" } });
		for (const id of ["actor", "owner", "child-user", "supervisor"]) {
			await raw.user.create({
				data: { id, name: id, email: `${id}@example.test` },
			});
			await raw.member.create({
				data: {
					id,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			});
			await raw.accessMember.create({
				data: {
					userId: id,
					roleIds: id === "actor" || id === "supervisor" ? [id] : [],
					teamIds: [id === "child-user" ? "child" : "sibling"],
					managedTeamIds: id === "supervisor" ? ["department"] : [],
				},
			});
		}
		await raw.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await raw.accessRole.create({
			data: {
				id: "actor",
				name: "Actor",
				grants: ["read", "update", "download"].map((action) => ({
					resource: "company",
					action,
					scope: "own",
				})),
			},
		});
		await raw.accessRole.create({
			data: {
				id: "supervisor",
				name: "Supervisor",
				grants: [
					{
						resource: "company",
						action: "read",
						scope: "managed_department_tree",
					},
				],
			},
		});
		const own = await raw.company.create({
			data: { name: "Owned", ownerId: "actor" },
		});
		const shared = await raw.company.create({
			data: {
				name: "Second follower",
				ownerId: "owner",
				followingMembers: {
					create: [{ userId: "owner" }, { userId: "actor" }],
				},
			},
		});
		const child = await raw.company.create({
			data: {
				name: "Child follower",
				ownerId: "owner",
				followingMembers: {
					create: [{ userId: "owner" }, { userId: "child-user" }],
				},
			},
		});
		const outside = await raw.company.create({
			data: { name: "Outside", ownerId: "owner" },
		});
		const service = new AccessService(raw);
		expect(
			await raw.$transaction((tx) =>
				customerCapacityUsage(tx, ["actor", "owner", "child-user"]),
			),
		).toEqual(
			expect.arrayContaining([
				{ ownerId: "actor", count: 2n },
				{ ownerId: "owner", count: 3n },
				{ ownerId: "child-user", count: 1n },
			]),
		);
		await raw.customerCapacityLimit.create({
			data: { userId: "actor", quantity: 2 },
		});
		await expect(
			raw.$transaction((tx) => assertCustomerCapacityAvailable(tx, "actor")),
		).rejects.toBeInstanceOf(CustomerCapacityExceededError);
		await expect(
			raw.$transaction((tx) => assertCustomerCapacityAvailable(tx, "actor", 0)),
		).resolves.toBeUndefined();
		const ids = async (scope: Record<string, unknown>) =>
			(
				await raw.company.findMany({
					where: scope as Prisma.CompanyWhereInput,
					select: { id: true },
				})
			)
				.map((row) => row.id)
				.sort();
		expect(await ids(await service.scope("actor", "company"))).toEqual(
			[own.id, shared.id].sort(),
		);
		expect(await ids(companyListScope("mine", "actor"))).toEqual(
			[own.id, shared.id].sort(),
		);
		expect(await ids(companyListScope("followed", "actor"))).toEqual([]);
		expect(await ids(await recordAccessScope(raw, "actor", "company"))).toEqual(
			[own.id, shared.id].sort(),
		);
		for (const action of ["read", "update", "download"] as const)
			expect(
				await recordActionAllowed(raw, "actor", "company", shared.id, action),
			).toBe(true);
		for (const action of [
			"delete",
			"merge",
			"reassign",
			"delete_document",
		] as const)
			expect(
				await recordActionAllowed(raw, "actor", "company", shared.id, action),
			).toBe(false);
		expect(
			await recordActionAllowed(raw, "actor", "company", outside.id, "read"),
		).toBe(false);
		expect(await ids(await service.scope("supervisor", "company"))).toEqual([
			child.id,
		]);
		expect(
			await ids(await recordAccessScope(raw, "supervisor", "company")),
		).toEqual([child.id]);
		expect(
			await recordActionAllowed(raw, "supervisor", "company", child.id, "read"),
		).toBe(true);
		expect(
			await recordActionAllowed(
				raw,
				"supervisor",
				"company",
				shared.id,
				"read",
			),
		).toBe(false);
		await raw.accessRole.update({
			where: { id: "actor" },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		expect(
			await recordActionAllowed(raw, "actor", "company", shared.id, "update"),
		).toBe(false);
		expect(
			await recordActionAllowed(raw, "actor", "company", shared.id, "read"),
		).toBe(true);
		await raw.customerFollower.delete({
			where: { companyId_userId: { companyId: shared.id, userId: "actor" } },
		});
		expect(
			await raw.$transaction((tx) => customerCapacityUsage(tx, ["actor"])),
		).toEqual([{ ownerId: "actor", count: 1n }]);
		await expect(
			raw.$transaction((tx) => assertCustomerCapacityAvailable(tx, "actor")),
		).resolves.toBeUndefined();
		expect(await ids(companyListScope("mine", "actor"))).toEqual([own.id]);
		expect(await ids(await service.scope("actor", "company"))).toEqual([
			own.id,
		]);
		expect(await ids(await recordAccessScope(raw, "actor", "company"))).toEqual(
			[own.id],
		);
		expect(
			await recordActionAllowed(raw, "actor", "company", shared.id, "read"),
		).toBe(false);
		expect(
			(
				await raw.customerFollower.findMany({ where: { companyId: shared.id } })
			).map((row) => row.userId),
		).toEqual(["owner"]);
		await raw.customerFollower.create({
			data: { companyId: shared.id, userId: "actor" },
		});
		await raw.company.update({
			where: { id: shared.id },
			data: { ownerId: null, poolState: "PUBLIC", poolEnteredAt: new Date() },
		});
		expect(await ids(await service.scope("actor", "company"))).toEqual([
			own.id,
		]);
		expect(
			await recordActionAllowed(raw, "actor", "company", shared.id, "read"),
		).toBe(false);
		await raw.user.update({
			where: { id: "actor" },
			data: { disabledAt: new Date() },
		});
		expect(
			await recordActionAllowed(raw, "actor", "company", own.id, "read"),
		).toBe(false);
		expect(await ids(await recordAccessScope(raw, "actor", "company"))).toEqual(
			[],
		);
		const companies = new CompaniesService(
			raw,
			{ companyCreated: async () => {} } as never,
			{} as never,
			{ backfill: async () => {} } as never,
			{} as never,
			{} as never,
		);
		const created = await companies.create(
			companyCreateInput.parse({
				name: "Created with follower",
				domain: "",
				ownerId: "owner",
			}),
		);
		expect(
			await raw.customerFollower.findMany({
				where: { companyId: created.id },
				select: { userId: true, grantedById: true },
			}),
		).toEqual([{ userId: "owner", grantedById: null }]);
		await raw.customerCapacityLimit.update({
			where: { userId: "actor" },
			data: { quantity: 0 },
		});
		await expect(
			companies.create(
				companyCreateInput.parse({
					name: "Capacity rejected creation",
					domain: "",
					ownerId: "actor",
				}),
			),
		).rejects.toThrow();
		expect(
			await raw.company.count({
				where: { name: "Capacity rejected creation" },
			}),
		).toBe(0);
		await raw.customerFollower.createMany({
			data: [
				{ companyId: created.id, userId: "child-user" },
				{ companyId: created.id, userId: "actor" },
			],
		});
		await raw.customerCapacityLimit.create({
			data: { userId: "child-user", quantity: 2 },
		});
		await companies.update(created.id, { ownerId: "child-user" });
		expect(
			(
				await raw.customerFollower.findMany({
					where: { companyId: created.id },
					orderBy: { userId: "asc" },
					select: { userId: true },
				})
			).map((row) => row.userId),
		).toEqual(["actor", "child-user"]);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: created.id } }))
				.followingVersion,
		).toBe(1);
	} finally {
		await raw.$disconnect();
	}
});
