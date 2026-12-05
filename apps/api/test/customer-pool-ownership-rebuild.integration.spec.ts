import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { poolOrganizationOwnershipRebuildInput } from "../src/companies/customer-pool-organizations.contracts";
import { CustomerPoolOrganizationsService } from "../src/companies/customer-pool-organizations.service";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	target.hostname !== "127.0.0.1" ||
	target.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(target.pathname)
)
	throw Error("Owned pool ownership rebuild database required");

test("ownership rebuild assigns only unambiguous customers and keeps duplicate scope unchanged", async () => {
	try {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned rebuild",
				slug: "owned-rebuild",
				createdAt: new Date(),
			},
		});
		for (const id of ["owner", "manager", "reader", "disabled"]) {
			await db.user.create({
				data: {
					id,
					name: id,
					email: `${id}@example.test`,
					disabledAt: id === "disabled" ? new Date() : null,
				},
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
		await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
		for (const id of ["manager", "reader"]) {
			await db.accessRole.create({
				data: {
					id,
					name: id,
					grants: [
						{ resource: "settings", action: "read", scope: "all" },
						...(id === "manager"
							? [{ resource: "settings", action: "manage", scope: "all" }]
							: []),
					],
				},
			});
			await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
		}
		const service = new CustomerPoolOrganizationsService(accessDatabase(db));
		const first = await service.create("owner", {
			name: "First",
			userIds: ["owner", "manager"],
			settingsVersion: 0,
		});
		const second = await service.create("owner", {
			name: "Second",
			userIds: ["manager"],
			settingsVersion: 1,
		});
		await expect(
			service.ownershipRebuild("owner", { settingsVersion: 2 }),
		).rejects.toBeInstanceOf(ConflictException);
		await service.configure("owner", {
			enabled: true,
			defaultGroupId: first.group.id,
			version: 2,
		});
		const customers = await Promise.all([
			db.company.create({ data: { name: "Unique", ownerId: "owner" } }),
			db.company.create({
				data: {
					name: "Public",
					poolState: "PUBLIC",
					poolEnteredAt: new Date(),
				},
			}),
			db.company.create({ data: { name: "Ambiguous", ownerId: "manager" } }),
			db.company.create({
				data: {
					name: "Mismatch",
					ownerId: "owner",
					poolGroupId: second.group.id,
				},
			}),
			db.company.create({ data: { name: "Inactive", ownerId: "disabled" } }),
			db.company.create({ data: { name: "No follower" } }),
			db.company.create({
				data: {
					name: "Consistent",
					ownerId: "owner",
					poolGroupId: first.group.id,
				},
			}),
			db.company.create({ data: { name: "Recycled", ownerId: "owner" } }),
		]);
		const [
			unique,
			publicCustomer,
			ambiguous,
			mismatch,
			inactive,
			noFollower,
			consistent,
			recycled,
		] = customers;
		if (
			!unique ||
			!publicCustomer ||
			!ambiguous ||
			!mismatch ||
			!inactive ||
			!noFollower ||
			!consistent ||
			!recycled
		)
			throw Error("Owned customers required");
		await db.customerRecycleEntry.create({
			data: { companyId: recycled.id, deletedById: "owner" },
		});
		await expect(
			service.ownershipRebuild("reader", { settingsVersion: 3 }),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			poolOrganizationOwnershipRebuildInput.safeParse({
				settingsVersion: 3,
				actorId: "owner",
			}).success,
		).toBe(false);
		const context = await new AccessService(db).requestContext(
			"manager",
			"customerPoolOrganizations.ownershipRebuild",
			true,
		);
		if (!context) throw Error("Owned manager context required");
		expect(
			await withAccess(context, () =>
				accessDatabase(db).company.findUnique({ where: { id: unique.id } }),
			),
		).toBeNull();
		const result = await withAccess(context, () =>
			service.ownershipRebuild("manager", { settingsVersion: 3 }),
		);
		expect(result).toMatchObject({
			settingsVersion: 4,
			assigned: 2,
			checked: 7,
			ready: 1,
			assignable: 2,
			review: 4,
		});
		for (const customer of [unique, publicCustomer]) {
			expect(
				await db.company.findUnique({ where: { id: customer.id } }),
			).toMatchObject({
				poolGroupId: first.group.id,
				poolVersion: customer.poolVersion + 1,
				ownerId: customer.ownerId,
				followingVersion: customer.followingVersion,
			});
		}
		for (const customer of [
			ambiguous,
			mismatch,
			inactive,
			noFollower,
			consistent,
			recycled,
		]) {
			expect(
				await db.company.findUnique({ where: { id: customer.id } }),
			).toMatchObject({
				poolGroupId: customer.poolGroupId,
				poolVersion: customer.poolVersion,
				updatedAt: customer.updatedAt,
			});
		}
		expect(
			await db.customerPoolOwnershipReview.count({
				where: { status: "PENDING", settingsVersion: 4 },
			}),
		).toBe(4);
		expect(
			await db.customerPoolOwnershipReview.findUnique({
				where: { companyId: ambiguous.id },
			}),
		).toMatchObject({
			reasons: ["GROUP_AMBIGUOUS"],
			version: 1,
			resolvedById: null,
			resolvedAt: null,
		});
		expect((await service.read("owner")).settings).toMatchObject({
			activeDuplicateScope: "COMPANY",
			requestedDuplicateScope: "POOL_GROUP",
			version: 4,
		});
		expect(
			await db.accessAudit.count({
				where: { action: "customer_pool_organizations.rebuild" },
			}),
		).toBe(1);
		await expect(
			service.ownershipRebuild("manager", { settingsVersion: 3 }),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await db.accessAudit.count({
				where: { action: "customer_pool_organizations.rebuild" },
			}),
		).toBe(1);
		await expect(
			service.configure("owner", {
				enabled: false,
				defaultGroupId: first.group.id,
				version: 4,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		await db.company.update({
			where: { id: ambiguous.id },
			data: { ownerId: "owner" },
		});
		const secondResult = await service.ownershipRebuild("owner", {
			settingsVersion: 4,
		});
		expect(secondResult).toMatchObject({
			settingsVersion: 5,
			assigned: 1,
			checked: 7,
			ready: 3,
			review: 3,
		});
		expect(
			await db.customerPoolOwnershipReview.findUnique({
				where: { companyId: ambiguous.id },
			}),
		).toMatchObject({ status: "RESOLVED", resolvedById: "owner", version: 2 });
		expect(
			(
				await db.customerPoolOwnershipReview.findUniqueOrThrow({
					where: { companyId: ambiguous.id },
				})
			).resolvedAt,
		).toBeInstanceOf(Date);
		expect(
			await db.customerPoolOwnershipReview.count({
				where: { status: "PENDING", settingsVersion: 5 },
			}),
		).toBe(3);
		expect(
			await db.customerPoolOwnershipReview.findUnique({
				where: { companyId: mismatch.id },
			}),
		).toMatchObject({ status: "PENDING", version: 2 });
		const attempts = await Promise.allSettled([
			service.ownershipRebuild("owner", { settingsVersion: 5 }),
			service.ownershipRebuild("owner", { settingsVersion: 5 }),
		]);
		expect(
			attempts.filter((attempt) => attempt.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			attempts.filter((attempt) => attempt.status === "rejected"),
		).toHaveLength(1);
		expect((await service.read("owner")).settings).toMatchObject({
			activeDuplicateScope: "COMPANY",
			requestedDuplicateScope: "POOL_GROUP",
			version: 6,
		});
		await db.accessRole.update({
			where: { id: "manager" },
			data: { grants: [] },
		});
		await expect(
			withAccess(context, () =>
				service.ownershipRebuild("manager", { settingsVersion: 6 }),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect((await service.read("owner")).settings.version).toBe(6);
		await expect(
			service.ownershipCancel("reader", { settingsVersion: 6 }),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			service.ownershipCancel("owner", { settingsVersion: 5 }),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await service.ownershipCancel("owner", { settingsVersion: 6 }),
		).toEqual({ settingsVersion: 7 });
		expect((await service.read("owner")).settings).toMatchObject({
			activeDuplicateScope: "COMPANY",
			requestedDuplicateScope: null,
		});
		expect(
			await db.customerPoolOwnershipReview.count({
				where: { status: "PENDING" },
			}),
		).toBe(3);
		expect(
			await db.accessAudit.count({
				where: { action: "customer_pool_organizations.assign" },
			}),
		).toBe(3);
		expect(
			await db.company.findUnique({ where: { id: unique.id } }),
		).toMatchObject({ poolGroupId: first.group.id });
		await expect(
			service.ownershipCancel("owner", { settingsVersion: 7 }),
		).rejects.toBeInstanceOf(ConflictException);
		await service.configure("owner", {
			enabled: false,
			defaultGroupId: first.group.id,
			version: 7,
		});
		expect((await service.read("owner")).settings).toMatchObject({
			enabled: false,
			version: 8,
		});
	} finally {
		await db.$disconnect();
	}
});
