import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { poolOrganizationGroupCreateInput } from "../src/companies/customer-pool-organizations.contracts";
import { CustomerPoolOrganizationsService } from "../src/companies/customer-pool-organizations.service";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	target.hostname !== "127.0.0.1" ||
	target.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(target.pathname)
)
	throw Error("Owned pool organization database required");

test("pool organization management checks live grants, memberships and concurrent versions", async () => {
	try {
		expect(await db.organization.count()).toBe(0);
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned pool organizations",
				slug: "owned-pool",
				createdAt: new Date(),
			},
		});
		for (const id of ["owner", "manager", "reader", "disabled", "outsider"]) {
			await db.user.create({
				data: {
					id,
					name: id,
					email: `${id}@example.test`,
					disabledAt: id === "disabled" ? new Date() : null,
				},
			});
			if (id !== "outsider")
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
		const access = new AccessService(db);
		expect((await service.read("reader")).settings).toMatchObject({
			enabled: false,
			version: 0,
			activeDuplicateScope: "COMPANY",
		});
		expect(await db.customerPoolOrganizationSettings.count()).toBe(0);
		await expect(service.read("outsider")).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await expect(
			service.create("reader", {
				name: "Denied",
				userIds: [],
				settingsVersion: 0,
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			poolOrganizationGroupCreateInput.safeParse({
				name: "Fake actor",
				userIds: [],
				settingsVersion: 0,
				userId: "owner",
			}).success,
		).toBe(false);
		for (const userId of ["disabled", "outsider"])
			await expect(
				service.create("manager", {
					name: "Invalid member",
					userIds: [userId],
					settingsVersion: 0,
				}),
			).rejects.toBeInstanceOf(ForbiddenException);
		expect(await db.customerPoolGroup.count()).toBe(0);
		expect(await db.accessAudit.count()).toBe(0);
		const context = await access.requestContext(
			"manager",
			"customerPoolOrganizations.create",
			true,
		);
		if (!context) throw Error("Settings manager context required");
		expect(context).toMatchObject({
			resource: "settings",
			action: "manage_pool_groups",
		});
		const first = await withAccess(context, () =>
			service.create("manager", {
				name: "First pool",
				userIds: ["owner", "manager"],
				settingsVersion: 0,
			}),
		);
		expect(first.settingsVersion).toBe(1);
		const second = await service.create("owner", {
			name: "Second pool",
			userIds: ["manager"],
			settingsVersion: 1,
		});
		expect(second.settingsVersion).toBe(2);
		expect(
			await db.customerPoolGroupMember.count({ where: { userId: "manager" } }),
		).toBe(2);
		await expect(
			service.create("owner", {
				name: "First pool",
				userIds: [],
				settingsVersion: 2,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect((await service.read("owner")).settings.version).toBe(2);
		await expect(
			service.save("owner", {
				id: first.group.id,
				version: 2,
				settingsVersion: 2,
				name: "Stale rename",
				userIds: ["owner"],
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			(
				await db.customerPoolGroup.findUniqueOrThrow({
					where: { id: first.group.id },
				})
			).name,
		).toBe("First pool");
		const configured = await service.configure("owner", {
			enabled: true,
			defaultGroupId: first.group.id,
			version: 2,
		});
		expect(configured).toMatchObject({
			enabled: true,
			version: 3,
			activeDuplicateScope: "COMPANY",
		});
		await expect(
			service.delete("owner", {
				id: first.group.id,
				version: 1,
				settingsVersion: 3,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		const company = await db.company.create({
			data: {
				name: "Owned group customer",
				ownerId: "manager",
				poolGroupId: first.group.id,
				followingMembers: { create: { userId: "owner" } },
			},
		});
		expect(
			await withAccess(context, () =>
				accessDatabase(db).company.findUnique({ where: { id: company.id } }),
			),
		).toBeNull();
		expect(
			(await withAccess(context, () => service.read("manager"))).groups.find(
				(group) => group.id === first.group.id,
			)?._count.companies,
		).toBe(1);
		await expect(
			withAccess(context, () =>
				service.save("manager", {
					id: first.group.id,
					version: 1,
					settingsVersion: 3,
					name: "First pool",
					userIds: [],
				}),
			),
		).rejects.toBeInstanceOf(ConflictException);
		const hiddenCustomer = await db.company.create({
			data: {
				name: "Hidden pool customer",
				ownerId: "owner",
				poolGroupId: second.group.id,
			},
		});
		expect(
			await withAccess(context, () => service.ownershipCheck("manager")),
		).toMatchObject({
			checked: 2,
			ready: 1,
			assignable: 0,
			review: 1,
			reasons: [{ reason: "GROUP_MISMATCH", count: 1 }],
		});
		const inspectionCustomers = await Promise.all([
			db.company.create({
				data: { name: "Ambiguous groups", ownerId: "manager" },
			}),
			db.company.create({
				data: { name: "Unique common group", ownerId: "owner" },
			}),
			db.company.create({ data: { name: "No follower" } }),
			db.company.create({
				data: { name: "Inactive follower", ownerId: "disabled" },
			}),
			db.company.create({
				data: {
					name: "Public default",
					poolState: "PUBLIC",
					poolEnteredAt: new Date(),
				},
			}),
		]);
		const recycled = await db.company.create({
			data: { name: "Recycled not inspected" },
		});
		await db.customerRecycleEntry.create({
			data: { companyId: recycled.id, deletedById: "owner" },
		});
		const inspected = await withAccess(context, () =>
			service.ownershipCheck("manager"),
		);
		expect(inspected).toMatchObject({
			enabled: true,
			settingsVersion: 3,
			checked: 7,
			ready: 1,
			assignable: 2,
			review: 4,
		});
		expect(inspected.reasons).toEqual([
			{ reason: "GROUP_AMBIGUOUS", count: 1 },
			{ reason: "GROUP_MISMATCH", count: 1 },
			{ reason: "INACTIVE_FOLLOWER", count: 1 },
			{ reason: "NO_FOLLOWER", count: 1 },
		]);
		expect(Object.keys(inspected).sort()).toEqual([
			"assignable",
			"checked",
			"enabled",
			"ready",
			"reasons",
			"review",
			"settingsVersion",
		]);
		expect(
			await db.company.count({
				where: {
					id: { in: inspectionCustomers.map((company) => company.id) },
					poolGroupId: null,
				},
			}),
		).toBe(5);
		expect(await db.customerPoolOwnershipReview.count()).toBe(0);
		expect((await service.read("owner")).settings).toMatchObject({
			activeDuplicateScope: "COMPANY",
			requestedDuplicateScope: null,
			version: 3,
		});
		await db.company.deleteMany({
			where: {
				id: {
					in: [
						...inspectionCustomers.map((company) => company.id),
						recycled.id,
					],
				},
			},
		});
		await expect(
			withAccess(context, () =>
				service.delete("manager", {
					id: second.group.id,
					version: 1,
					settingsVersion: 3,
				}),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await db.customerPoolGroupMember.count({
				where: { groupId: first.group.id },
			}),
		).toBe(2);
		await db.company.delete({ where: { id: hiddenCustomer.id } });
		await expect(
			service.save("owner", {
				id: first.group.id,
				version: 1,
				settingsVersion: 3,
				name: "First pool",
				userIds: [],
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await db.customerPoolGroupMember.count({
				where: { groupId: first.group.id },
			}),
		).toBe(2);
		expect(
			(
				await db.customerPoolGroup.findUniqueOrThrow({
					where: { id: first.group.id },
				})
			).version,
		).toBe(1);
		await db.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID },
			data: { activeDuplicateScope: "POOL_GROUP" },
		});
		await expect(
			service.configure("owner", {
				enabled: false,
				defaultGroupId: first.group.id,
				version: 3,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect((await service.read("owner")).settings.enabled).toBe(true);
		await db.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID },
			data: { activeDuplicateScope: "COMPANY" },
		});
		await db.company.delete({ where: { id: company.id } });
		const saved = await service.save("manager", {
			id: first.group.id,
			version: 1,
			settingsVersion: 3,
			name: "Renamed pool",
			userIds: ["owner"],
		});
		expect(saved).toMatchObject({ settingsVersion: 4, group: { version: 2 } });
		expect(
			await db.customerPoolGroupMember.count({
				where: { groupId: first.group.id, userId: "manager" },
			}),
		).toBe(0);
		await db.accessRole.update({
			where: { id: "manager" },
			data: { grants: [] },
		});
		await expect(
			withAccess(context, () =>
				service.create("manager", {
					name: "Revoked",
					userIds: [],
					settingsVersion: 4,
				}),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			await db.customerPoolGroup.count({ where: { name: "Revoked" } }),
		).toBe(0);
		const attempts = await Promise.allSettled(
			["Concurrent one", "Concurrent two"].map((name) =>
				service.create("owner", { name, userIds: [], settingsVersion: 4 }),
			),
		);
		expect(
			attempts.filter((attempt) => attempt.status === "fulfilled"),
		).toHaveLength(1);
		const rejected = attempts.find((attempt) => attempt.status === "rejected");
		if (rejected?.status !== "rejected")
			throw Error("Expected concurrent rejection");
		expect(rejected.reason).toBeInstanceOf(ConflictException);
		expect((await service.read("owner")).settings.version).toBe(5);
		expect(
			(await service.members("owner")).map((member) => member.id).sort(),
		).toEqual(["manager", "owner", "reader"]);
		expect(await db.accessAudit.count()).toBe(5);
		const deleted = await service.delete("owner", {
			id: second.group.id,
			version: 1,
			settingsVersion: 5,
		});
		expect(deleted).toEqual({ deleted: true, settingsVersion: 6 });
		expect(
			await db.customerPoolGroupMember.count({
				where: { groupId: second.group.id },
			}),
		).toBe(0);
	} finally {
		await db.$disconnect();
	}
});
