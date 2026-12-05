import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { readCustomerDuplicateScope } from "@crm/db/customer-duplicate-check";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { poolOrganizationDuplicateScopeInput } from "../src/companies/customer-pool-organizations.contracts";
import { CustomerPoolOrganizationsService } from "../src/companies/customer-pool-organizations.service";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	target.hostname !== "127.0.0.1" ||
	target.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(target.pathname)
)
	throw Error("Owned activation database required");

test("duplicate scope activation rechecks ownership and rollback preserves assignments", async () => {
	try {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned activation",
				slug: "owned-activation",
				createdAt: new Date(),
			},
		});
		for (const id of ["owner", "reader"]) {
			await db.user.create({
				data: { id, name: id, email: `${id}@owned.test` },
			});
			await db.member.create({
				data: {
					id,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: id === "owner" ? "owner" : "member",
					createdAt: new Date(),
				},
			});
		}
		const service = new CustomerPoolOrganizationsService(db);
		const group = await service.create("owner", {
			name: "Owned group",
			userIds: ["owner"],
			settingsVersion: 0,
		});
		await service.configure("owner", {
			enabled: true,
			defaultGroupId: group.group.id,
			version: 1,
		});
		expect(
			poolOrganizationDuplicateScopeInput.safeParse({
				settingsVersion: 2,
				scope: "POOL_GROUP",
				actorId: "owner",
			}).success,
		).toBe(false);
		await expect(
			service.duplicateScope("owner", {
				settingsVersion: 2,
				scope: "POOL_GROUP",
			}),
		).rejects.toBeInstanceOf(ConflictException);
		const customer = await db.company.create({
			data: { name: "Owned customer", ownerId: "owner" },
		});
		await service.ownershipRebuild("owner", { settingsVersion: 2 });
		const assigned = await db.company.findUniqueOrThrow({
			where: { id: customer.id },
		});
		expect(assigned.poolGroupId).toBe(group.group.id);
		expect(
			await db.customerPoolOwnershipReview.count({
				where: { status: "PENDING" },
			}),
		).toBe(0);
		await expect(
			service.duplicateScope("reader", {
				settingsVersion: 3,
				scope: "POOL_GROUP",
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			service.duplicateScope("owner", {
				settingsVersion: 2,
				scope: "POOL_GROUP",
			}),
		).rejects.toBeInstanceOf(ConflictException);
		await db.company.update({
			where: { id: customer.id },
			data: { ownerId: "reader" },
		});
		await expect(
			service.duplicateScope("owner", {
				settingsVersion: 3,
				scope: "POOL_GROUP",
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect((await service.read("owner")).settings).toMatchObject({
			version: 3,
			activeDuplicateScope: "COMPANY",
			requestedDuplicateScope: "POOL_GROUP",
		});
		expect(
			await db.accessAudit.count({
				where: { action: "customer_pool_organizations.duplicate_scope" },
			}),
		).toBe(0);
		await db.company.update({
			where: { id: customer.id },
			data: { ownerId: "owner" },
		});
		await db.company.update({
			where: { id: customer.id },
			data: { ownerId: "reader" },
		});
		await service.ownershipRebuild("owner", { settingsVersion: 3 });
		expect(
			await db.customerPoolOwnershipReview.count({
				where: { status: "PENDING" },
			}),
		).toBe(1);
		await db.company.update({
			where: { id: customer.id },
			data: { ownerId: "owner" },
		});
		await expect(
			service.duplicateScope("owner", {
				settingsVersion: 4,
				scope: "POOL_GROUP",
			}),
		).rejects.toThrow("待审核");
		expect((await service.read("owner")).settings.version).toBe(4);
		await service.ownershipRebuild("owner", { settingsVersion: 4 });
		expect(
			await db.customerPoolOwnershipReview.count({
				where: { status: "PENDING" },
			}),
		).toBe(0);
		const recycled = await db.company.create({
			data: { name: "Owned recycled anomaly", ownerId: "reader" },
		});
		await db.customerRecycleEntry.create({
			data: { companyId: recycled.id, deletedById: "owner" },
		});
		const ready = Promise.withResolvers<number>();
		const release = Promise.withResolvers<void>();
		const writer = db.$transaction(
			async (tx) => {
				await readCustomerDuplicateScope(tx);
				const rows = await tx.$queryRaw<
					{ pid: number }[]
				>`SELECT pg_backend_pid() AS pid`;
				ready.resolve(rows[0]?.pid ?? 0);
				await release.promise;
			},
			{ timeout: 15000 },
		);
		const holderPid = await ready.promise;
		const activating = service.duplicateScope("owner", {
			settingsVersion: 5,
			scope: "POOL_GROUP",
		});
		let waiting = false;
		try {
			const deadline = Date.now() + 10000;
			while (Date.now() < deadline && !waiting) {
				const rows = await db.$queryRaw<{ waiting: boolean }[]>`SELECT EXISTS(
					SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
					AND ${holderPid} = ANY(pg_blocking_pids(pid))) AS waiting`;
				waiting = rows[0]?.waiting ?? false;
				if (!waiting) await Bun.sleep(10);
			}
			expect(waiting).toBe(true);
			expect((await service.read("owner")).settings).toMatchObject({
				version: 5,
				activeDuplicateScope: "COMPANY",
			});
		} finally {
			release.resolve();
			await writer;
		}
		const active = await activating;
		expect(active).toMatchObject({
			settingsVersion: 6,
			activeDuplicateScope: "POOL_GROUP",
			checked: 1,
		});
		expect(
			await db.$transaction((tx) => readCustomerDuplicateScope(tx)),
		).toMatchObject({
			activeDuplicateScope: "POOL_GROUP",
			version: 6,
		});
		expect(
			(await service.read("owner")).settings.requestedDuplicateScope,
		).toBeNull();
		await expect(
			service.configure("owner", {
				enabled: false,
				defaultGroupId: group.group.id,
				version: 6,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			service.duplicateScope("owner", { settingsVersion: 3, scope: "COMPANY" }),
		).rejects.toBeInstanceOf(ConflictException);
		await service.duplicateScope("owner", {
			settingsVersion: 6,
			scope: "COMPANY",
		});
		expect((await service.read("owner")).settings).toMatchObject({
			version: 7,
			enabled: true,
			activeDuplicateScope: "COMPANY",
			requestedDuplicateScope: null,
		});
		expect(
			await db.$transaction((tx) => readCustomerDuplicateScope(tx)),
		).toMatchObject({
			activeDuplicateScope: "COMPANY",
			version: 7,
		});
		expect(
			await db.company.findUniqueOrThrow({ where: { id: customer.id } }),
		).toMatchObject({
			poolGroupId: group.group.id,
			poolVersion: assigned.poolVersion,
			followingVersion: assigned.followingVersion,
		});
		expect(
			await db.accessAudit.count({
				where: { action: "customer_pool_organizations.duplicate_scope" },
			}),
		).toBe(2);
		await service.configure("owner", {
			enabled: false,
			defaultGroupId: group.group.id,
			version: 7,
		});
		expect((await service.read("owner")).settings.enabled).toBe(false);
	} finally {
		await db.$disconnect();
	}
});
