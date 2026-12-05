import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { Prisma, PrismaClient } from "@crm/db";
import { recordActionAllowed } from "@crm/db/access-runtime";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import { accessDatabase } from "../src/access/access-database";
import { CustomerOwnerTargetsService } from "../src/companies/customer-owner-targets.service";
import { CustomerOwnerTransferService } from "../src/companies/customer-owner-transfer.service";

test("transfer and reassignment independently authorize preparation, targets, commit and replay", async () => {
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
	const db = accessDatabase(raw);
	try {
		await raw.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned reassignment",
				slug: "owned-reassignment",
				createdAt: new Date(),
			},
		});
		for (const id of ["actor", "target", "extra"]) {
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
		}
		await raw.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await raw.accessRole.create({
			data: { id: "actor-role", name: "Owned role", grants: [] },
		});
		await raw.accessMember.create({
			data: { userId: "actor", roleIds: ["actor-role"], teamIds: [] },
		});
		const company = await raw.company.create({
			data: {
				name: "Owned customer",
				ownerId: "actor",
				followingMembers: {
					create: [
						{ userId: "actor" },
						{ userId: "target" },
						{ userId: "extra" },
					],
				},
			},
		});
		await raw.customerCapacityLimit.create({
			data: { userId: "target", quantity: 1 },
		});
		const service = new CustomerOwnerTransferService(db);
		const targets = new CustomerOwnerTargetsService(db);
		const grant = async (action: "assign" | "reassign" | null) =>
			raw.accessRole.update({
				where: { id: "actor-role" },
				data: {
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						...(action ? [{ resource: "company", action, scope: "all" }] : []),
					],
				},
			});
		await grant("assign");
		expect(
			(await service.prepare("actor", { companyIds: [company.id] })).length,
		).toBe(1);
		await expect(
			service.prepare("actor", { companyIds: [company.id], mode: "REASSIGN" }),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			targets.list("actor", { mode: "REASSIGN" }),
		).rejects.toBeInstanceOf(ForbiddenException);
		const request = {
			requestId: crypto.randomUUID(),
			mode: "REASSIGN" as const,
			targetUserId: "target",
			companies: [
				{
					id: company.id,
					ownerId: "actor",
					updatedAt: company.updatedAt.toISOString(),
				},
			],
			sharing: { orders: false, mail: false, calendar: false },
		};
		await expect(service.apply("actor", request)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(await raw.customerOwnerTransferReceipt.count()).toBe(0);
		await grant("reassign");
		await expect(
			service.prepare("actor", { companyIds: [company.id] }),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(targets.list("actor", {})).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(
			(
				await service.prepare("actor", {
					companyIds: [company.id],
					mode: "REASSIGN",
				})
			).length,
		).toBe(1);
		expect(
			(await targets.list("actor", { mode: "REASSIGN" })).rows.some(
				(row) => row.id === "target",
			),
		).toBe(true);
		await expect(
			service.apply("actor", { ...request, mode: "TRANSFER" }),
		).rejects.toBeInstanceOf(ForbiddenException);
		const result = await service.apply("actor", request);
		expect(result.updated).toBe(1);
		expect(
			(
				await raw.customerFollower.findMany({
					where: { companyId: company.id },
					select: { userId: true },
				})
			).map((row) => row.userId),
		).toEqual(["target"]);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: company.id } }))
				.followingVersion,
		).toBe(1);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: company.id } }))
				.ownerId,
		).toBe("target");
		expect(await service.apply("actor", request)).toEqual(result);
		expect(await raw.customerOwnerTransferReceipt.count()).toBe(1);
		expect(
			await raw.accessAudit.count({
				where: { action: "customer.owner.transfer" },
			}),
		).toBe(1);
		await grant(null);
		await expect(service.apply("actor", request)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(await raw.customerOwnerTransferReceipt.count()).toBe(1);
		await raw.company.update({
			where: { id: company.id },
			data: {
				ownerId: "actor",
				followingMembers: {
					create: [{ userId: "actor" }, { userId: "extra" }],
				},
			},
		});
		await raw.accessRole.update({
			where: { id: "actor-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "company", action: "assign", scope: "all" },
				],
			},
		});
		const prepared = await service.prepare("actor", {
			companyIds: [company.id],
			mode: "TRANSFER",
		});
		const transferred = await service.apply("actor", {
			...request,
			requestId: crypto.randomUUID(),
			companies: prepared,
			mode: "TRANSFER",
		});
		expect(transferred.updated).toBe(1);
		expect(
			(
				await raw.customerFollower.findMany({
					where: { companyId: company.id },
					orderBy: { userId: "asc" },
					select: { userId: true },
				})
			).map((row) => row.userId),
		).toEqual(["extra", "target"]);
		expect(
			await recordActionAllowed(raw, "actor", "company", company.id, "read"),
		).toBe(false);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: company.id } }))
				.followingVersion,
		).toBe(2);
	} finally {
		await raw.$disconnect();
	}
});
