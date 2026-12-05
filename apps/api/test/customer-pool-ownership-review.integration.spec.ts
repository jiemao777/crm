import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { resolveAutomaticCustomerPoolGroup } from "@crm/db/customer-duplicate-check";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { poolOrganizationOwnershipResolveInput } from "../src/companies/customer-pool-organizations.contracts";
import { CustomerPoolOrganizationsService } from "../src/companies/customer-pool-organizations.service";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	target.hostname !== "127.0.0.1" ||
	target.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(target.pathname)
)
	throw Error("Owned pool ownership review database required");

test("review filters customer visibility and resolves only consistent ownership with fresh permissions", async () => {
	try {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned review",
				slug: "owned-review",
				createdAt: new Date(),
			},
		});
		for (const id of ["owner", "editor", "reader", "no-read", "disabled"]) {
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
		for (const id of ["editor", "reader", "no-read"]) {
			await db.accessRole.create({
				data: {
					id,
					name: id,
					grants: [
						{ resource: "settings", action: "read", scope: "all" },
						...(id !== "reader"
							? [{ resource: "settings", action: "manage", scope: "all" }]
							: []),
						...(id !== "no-read"
							? [{ resource: "company", action: "read", scope: "own" }]
							: []),
						...(id === "editor"
							? [{ resource: "company", action: "update", scope: "own" }]
							: []),
					],
				},
			});
			await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
		}
		const service = new CustomerPoolOrganizationsService(accessDatabase(db));
		const first = await service.create("owner", {
			name: "First",
			userIds: ["editor", "reader", "owner"],
			settingsVersion: 0,
		});
		const second = await service.create("owner", {
			name: "Second",
			userIds: ["owner"],
			settingsVersion: 1,
		});
		await service.configure("owner", {
			enabled: true,
			defaultGroupId: first.group.id,
			version: 2,
		});
		const setGroup = await db.company.create({
			data: {
				name: "Change group",
				ownerId: "editor",
				poolGroupId: second.group.id,
			},
		});
		const addFollowers = await db.company.create({
			data: {
				name: "Add followers",
				ownerId: "editor",
				poolGroupId: second.group.id,
				followingMembers: { create: { userId: "owner" } },
			},
		});
		const recheck = await db.company.create({
			data: {
				name: "Recheck",
				ownerId: "editor",
				poolGroupId: second.group.id,
			},
		});
		const hidden = await db.company.create({
			data: {
				name: "Hidden customer",
				ownerId: "no-read",
				poolGroupId: first.group.id,
			},
		});
		const readOnly = await db.company.create({
			data: {
				name: "Read only",
				ownerId: "reader",
				poolGroupId: second.group.id,
			},
		});
		const inactive = await db.company.create({
			data: {
				name: "Inactive follower",
				ownerId: "editor",
				poolGroupId: second.group.id,
				followingMembers: { create: { userId: "disabled" } },
			},
		});
		await service.ownershipRebuild("owner", { settingsVersion: 3 });
		expect(await service.ownershipReviews("no-read", {})).toMatchObject({
			total: 0,
			items: [],
		});
		const readerRows = await service.ownershipReviews("reader", {});
		expect(readerRows.total).toBe(1);
		expect(readerRows.items[0]?.canChangeGroup).toBe(false);
		expect(readerRows.items.map((item) => item.companyId)).toEqual([
			readOnly.id,
		]);
		const context = await new AccessService(db).requestContext(
			"editor",
			"customerPoolOrganizations.ownershipResolve",
			true,
		);
		if (!context) throw Error("Owned editor context required");
		const editorRows = await withAccess(context, () =>
			service.ownershipReviews("editor", {}),
		);
		expect(editorRows.total).toBe(4);
		expect(editorRows.items.every((item) => item.canChangeGroup)).toBe(true);
		expect(editorRows.items.map((item) => item.companyId).sort()).toEqual(
			[setGroup.id, addFollowers.id, recheck.id, inactive.id].sort(),
		);
		expect(editorRows.items.some((item) => item.name === hidden.name)).toBe(
			false,
		);
		const ownerRows = await service.ownershipReviews("owner", {});
		expect(ownerRows.total).toBe(6);
		function input(rows: typeof ownerRows, companyId: string) {
			const item = rows.items.find((item) => item.companyId === companyId);
			if (!item) throw Error("Owned visible review required");
			return {
				companyId,
				settingsVersion: rows.settingsVersion,
				reviewVersion: item.reviewVersion,
				companyUpdatedAt: item.companyUpdatedAt,
				poolVersion: item.poolVersion,
				followingVersion: item.followingVersion,
			};
		}
		const setInput = input(editorRows, setGroup.id);
		expect(
			poolOrganizationOwnershipResolveInput.safeParse({
				...setInput,
				action: "SET_GROUP",
				groupId: first.group.id,
				actorId: "owner",
			}).success,
		).toBe(false);
		await expect(
			service.ownershipResolve("reader", {
				...input(readerRows, readOnly.id),
				action: "SET_GROUP",
				groupId: first.group.id,
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			service.ownershipResolve("no-read", {
				...input(ownerRows, hidden.id),
				action: "SET_GROUP",
				groupId: first.group.id,
			}),
		).rejects.toBeInstanceOf(NotFoundException);
		await db.accessRole.update({
			where: { id: "reader" },
			data: {
				grants: [
					{ resource: "settings", action: "read", scope: "all" },
					{ resource: "settings", action: "manage", scope: "all" },
					{ resource: "company", action: "read", scope: "own" },
				],
			},
		});
		await expect(
			service.ownershipResolve("reader", {
				...input(readerRows, readOnly.id),
				action: "SET_GROUP",
				groupId: first.group.id,
			}),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			service.ownershipResolve("no-read", {
				...input(ownerRows, hidden.id),
				action: "SET_GROUP",
				groupId: first.group.id,
			}),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			service.ownershipResolve("editor", {
				...input(ownerRows, hidden.id),
				action: "RECHECK",
			}),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			service.ownershipResolve("editor", {
				...setInput,
				reviewVersion: 99,
				action: "SET_GROUP",
				groupId: first.group.id,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			service.ownershipResolve("editor", {
				...setInput,
				followingVersion: 99,
				action: "SET_GROUP",
				groupId: first.group.id,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			service.ownershipResolve("editor", {
				...setInput,
				companyUpdatedAt: new Date(0).toISOString(),
				action: "SET_GROUP",
				groupId: first.group.id,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			service.ownershipResolve("editor", { ...setInput, action: "RECHECK" }),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			service.ownershipResolve("editor", {
				...input(editorRows, inactive.id),
				action: "SET_GROUP",
				groupId: first.group.id,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await db.company.findUnique({ where: { id: inactive.id } }),
		).toMatchObject({
			poolGroupId: second.group.id,
			poolVersion: inactive.poolVersion,
			updatedAt: inactive.updatedAt,
		});
		await expect(
			service.ownershipResolve("editor", {
				...input(editorRows, inactive.id),
				action: "ADD_FOLLOWERS_TO_GROUP",
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			await db.customerPoolGroupMember.count({
				where: { groupId: second.group.id, userId: "editor" },
			}),
		).toBe(0);
		expect(
			await db.accessAudit.count({
				where: { action: "customer_pool_organizations.resolve" },
			}),
		).toBe(0);
		expect((await service.read("owner")).settings.version).toBe(4);
		expect(
			await db.accessAudit.count({
				where: { action: "customer_pool_group.manual_selection" },
			}),
		).toBe(0);
		const changed = await withAccess(context, () =>
			service.ownershipResolve("editor", {
				...setInput,
				action: "SET_GROUP",
				groupId: first.group.id,
			}),
		);
		expect(changed).toEqual({ settingsVersion: 5, reviewVersion: 2 });
		expect(
			await db.accessAudit.count({
				where: {
					actorId: "editor",
					action: "customer_pool_group.manual_selection",
					targetId: first.group.id,
				},
			}),
		).toBe(1);
		expect(
			await db.company.findUnique({ where: { id: setGroup.id } }),
		).toMatchObject({
			ownerId: "editor",
			poolGroupId: first.group.id,
			poolVersion: setGroup.poolVersion + 1,
			followingVersion: setGroup.followingVersion,
		});
		expect(
			await db.customerPoolOwnershipReview.findUnique({
				where: { companyId: setGroup.id },
			}),
		).toMatchObject({ status: "RESOLVED", resolvedById: "editor" });
		const nextRows = await service.ownershipReviews("editor", {});
		expect(nextRows.total).toBe(3);
		const added = await service.ownershipResolve("editor", {
			...input(nextRows, addFollowers.id),
			action: "ADD_FOLLOWERS_TO_GROUP",
		});
		expect(added).toEqual({ settingsVersion: 6, reviewVersion: 2 });
		expect(
			await db.customerPoolGroupMember.count({
				where: { groupId: second.group.id },
			}),
		).toBe(2);
		expect(
			(
				await db.customerPoolGroup.findUniqueOrThrow({
					where: { id: second.group.id },
				})
			).version,
		).toBe(2);
		expect(
			await db.company.findUnique({ where: { id: addFollowers.id } }),
		).toMatchObject({
			updatedAt: addFollowers.updatedAt,
			followingVersion: addFollowers.followingVersion,
			poolVersion: addFollowers.poolVersion,
		});
		expect(
			await db.customerFollower.count({
				where: { companyId: addFollowers.id },
			}),
		).toBe(1);
		const addAudit = await db.accessAudit.findFirstOrThrow({
			where: {
				targetId: addFollowers.id,
				action: "customer_pool_organizations.resolve",
			},
		});
		expect(addAudit.after).toMatchObject({ addedFollowerIds: ["editor"] });
		expect(
			await db.$transaction((tx) =>
				resolveAutomaticCustomerPoolGroup(tx, { ownerId: "editor" }),
			),
		).toBe(first.group.id);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: "editor",
					action: "customer_pool_group.manual_selection",
				},
			}),
		).toBe(1);
		const readyRows = await service.ownershipReviews("editor", {});
		expect(
			readyRows.items.find((item) => item.companyId === recheck.id),
		).toMatchObject({ status: "READY", reasons: [] });
		await service.ownershipResolve("editor", {
			...input(readyRows, recheck.id),
			action: "RECHECK",
		});
		expect(
			await db.accessAudit.count({
				where: {
					actorId: "editor",
					action: "customer_pool_group.manual_selection",
				},
			}),
		).toBe(1);
		expect(
			await db.company.findUnique({ where: { id: recheck.id } }),
		).toMatchObject({
			updatedAt: recheck.updatedAt,
			poolVersion: recheck.poolVersion,
		});
		expect(
			(await service.ownershipReviews("editor", {})).items.map(
				(item) => item.companyId,
			),
		).toEqual([inactive.id]);
		expect((await service.read("owner")).settings).toMatchObject({
			version: 7,
			activeDuplicateScope: "COMPANY",
			requestedDuplicateScope: "POOL_GROUP",
		});
		await db.accessRole.update({
			where: { id: "editor" },
			data: {
				grants: [
					{ resource: "settings", action: "read", scope: "all" },
					{ resource: "settings", action: "manage", scope: "all" },
				],
			},
		});
		expect(
			(await withAccess(context, () => service.ownershipReviews("editor", {})))
				.total,
		).toBe(0);
		const finalRows = await service.ownershipReviews("owner", {});
		await expect(
			withAccess(context, () =>
				service.ownershipResolve("editor", {
					...input(finalRows, inactive.id),
					action: "SET_GROUP",
					groupId: first.group.id,
				}),
			),
		).rejects.toBeInstanceOf(NotFoundException);
		expect((await service.read("owner")).settings.version).toBe(7);
		const publicCustomer = await db.company.create({
			data: {
				name: "Public review",
				poolState: "PUBLIC",
				poolEnteredAt: new Date(),
				poolGroupId: second.group.id,
			},
		});
		await db.customerPoolOwnershipReview.create({
			data: {
				companyId: publicCustomer.id,
				settingsVersion: 7,
				reasons: ["DEFAULT_GROUP_MISSING"],
			},
		});
		expect(
			(await service.ownershipReviews("reader", {})).items.some(
				(item) => item.companyId === publicCustomer.id,
			),
		).toBe(false);
		const readerGrants = [
			{ resource: "settings", action: "read", scope: "all" },
			{ resource: "settings", action: "manage", scope: "all" },
			{ resource: "company", action: "read", scope: "own" },
			{ resource: "customer_pool", action: "read", scope: "all" },
		];
		await db.accessRole.update({
			where: { id: "reader" },
			data: { grants: readerGrants },
		});
		const publicRows = await service.ownershipReviews("reader", {});
		expect(
			publicRows.items.find((item) => item.companyId === publicCustomer.id),
		).toMatchObject({ status: "READY", canChangeGroup: false });
		const publicInput = {
			...input(publicRows, publicCustomer.id),
			action: "SET_GROUP" as const,
			groupId: first.group.id,
		};
		await expect(
			service.ownershipResolve("reader", publicInput),
		).rejects.toBeInstanceOf(NotFoundException);
		await db.accessRole.update({
			where: { id: "reader" },
			data: {
				grants: [
					...readerGrants,
					{ resource: "customer_pool", action: "update", scope: "all" },
				],
			},
		});
		expect(
			(await service.ownershipReviews("reader", {})).items.find(
				(item) => item.companyId === publicCustomer.id,
			)?.canChangeGroup,
		).toBe(true);
		expect(await service.ownershipResolve("reader", publicInput)).toEqual({
			settingsVersion: 8,
			reviewVersion: 2,
		});
		expect(
			await db.company.findUnique({ where: { id: publicCustomer.id } }),
		).toMatchObject({
			poolState: "PUBLIC",
			ownerId: null,
			poolGroupId: first.group.id,
			poolVersion: publicCustomer.poolVersion + 1,
		});
		expect((await service.read("owner")).settings.activeDuplicateScope).toBe(
			"COMPANY",
		);
		expect(
			(await service.ownershipReviews("owner", { page: 1 })).items,
		).toEqual([]);
	} finally {
		await db.$disconnect();
	}
});
