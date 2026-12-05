import { expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, Prisma } from "@crm/db";
import { AccessService } from "../../src/access/access.service";
import { CustomerBusinessTypesService } from "../../src/companies/customer-business-types.service";
import { CustomerGroupsService } from "../../src/companies/customer-groups.service";
import { CustomerSourcesService } from "../../src/companies/customer-sources.service";
import { CustomerStagesService } from "../../src/companies/customer-stages.service";
import { CustomerTagsService } from "../../src/companies/customer-tags.service";
import { verifyCustomerScheduleAttachmentStorage } from "./customer-schedule-attachment-storage";
import { verifyCustomerScheduleReminderGeneration } from "./customer-schedule-reminder-generation";
import { verifyCustomerSchedulesPersistence } from "./customer-schedules-persistence";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./owned-mail-database";

export async function verifyCustomerBusinessTypePersistence(actor: string) {
	const database = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	const role = await db.accessRole.findUniqueOrThrow({
		where: { id: actor },
		select: { grants: true },
	});
	const company = await db.company.findUniqueOrThrow({
		where: { id: actor },
		select: { businessTypeId: true, customerStageId: true, leadSource: true },
	});
	const service = new CustomerBusinessTypesService(db, new AccessService(db));
	const ids: string[] = [];
	const stageIds: string[] = [];
	const groupIds: string[] = [];
	const sourceIds: string[] = [];
	const tagIds: string[] = [];
	const tags = new CustomerTagsService(db, new AccessService(db));
	const sources = new CustomerSourcesService(db, new AccessService(db));
	const groups = new CustomerGroupsService(db, new AccessService(db));
	const stages = new CustomerStagesService(db, new AccessService(db));
	const name = `Type ${randomUUID().slice(0, 8)}`;
	await verifyCustomerSchedulesPersistence(actor);
	await verifyCustomerScheduleReminderGeneration(actor);
	await verifyCustomerScheduleAttachmentStorage(actor);
	try {
		await expect(
			service.save(actor, { mode: "create", name, position: 0 }),
		).rejects.toThrow();
		await expect(
			stages.save(actor, { mode: "create", name, color: "#000000" }),
		).rejects.toThrow();
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "company", action: "export", scope: "own" },
					{ resource: "company", action: "update", scope: "own" },
					{ resource: "settings", action: "manage", scope: "all" },
					{ resource: "settings", action: "read", scope: "all" },
				],
			},
		});
		const first = await service.save(actor, {
			mode: "create",
			name,
			position: 20,
		});
		ids.push(first.id);
		const second = await service.save(actor, {
			mode: "create",
			name: `${name} second`,
			position: 10,
		});
		ids.push(second.id);
		expect(
			(await service.options(actor))
				.filter((item) => ids.includes(item.id))
				.map((item) => item.id),
		).toEqual([second.id, first.id]);
		const updated = await service.save(actor, {
			mode: "update",
			id: first.id,
			version: first.version,
			name: `${name} renamed`,
			position: 0,
		});
		expect(updated.id).toBe(first.id);
		expect(updated.version).toBe(first.version + 1);
		await expect(
			service.save(actor, {
				mode: "update",
				id: first.id,
				version: first.version,
				name: `${name} stale`,
				position: 30,
			}),
		).rejects.toThrow();
		expect(
			(
				await db.customerBusinessType.findUniqueOrThrow({
					where: { id: first.id },
				})
			).name,
		).toBe(updated.name);
		await db.company.update({
			where: { id: actor },
			data: { businessTypeId: first.id },
		});
		await expect(
			service.delete(actor, { id: first.id, version: updated.version }),
		).rejects.toThrow();
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: actor } }))
				.businessTypeId,
		).toBe(first.id);
		expect(
			await db.customerBusinessType.count({ where: { id: first.id } }),
		).toBe(1);
		await db.company.update({
			where: { id: actor },
			data: { businessTypeId: company.businessTypeId },
		});
		await expect(
			service.delete(actor, { id: first.id, version: first.version }),
		).rejects.toThrow();
		expect(
			await service.delete(actor, { id: first.id, version: updated.version }),
		).toEqual({ deleted: true });
		expect(
			await db.customerBusinessType.count({ where: { id: first.id } }),
		).toBe(0);
		const stage = await stages.save(actor, {
			mode: "create",
			name,
			color: "#000000",
		});
		stageIds.push(stage.id);
		const nextStage = await stages.save(actor, {
			mode: "create",
			name: `${name} next`,
			color: "#bc5959",
		});
		stageIds.push(nextStage.id);
		expect(nextStage.position).toBe(stage.position + 1);
		await db.company.update({
			where: { id: actor },
			data: { customerStageId: stage.id },
		});
		const renamedStage = await stages.save(actor, {
			mode: "update",
			id: stage.id,
			version: stage.version,
			name: `${name} renamed`,
			color: "#bc5959",
		});
		expect(renamedStage.id).toBe(stage.id);
		expect(renamedStage.version).toBe(stage.version + 1);
		expect(
			(
				await db.company.findUniqueOrThrow({
					where: { id: actor },
					select: { customerStage: true },
				})
			).customerStage?.name,
		).toBe(renamedStage.name);
		await expect(
			stages.save(actor, {
				mode: "update",
				id: stage.id,
				version: stage.version,
				name: `${name} stale`,
				color: "#000000",
			}),
		).rejects.toThrow();
		await expect(
			stages.delete(actor, { id: stage.id, version: renamedStage.version }),
		).rejects.toThrow();
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: actor } }))
				.customerStageId,
		).toBe(stage.id);
		await db.company.update({
			where: { id: actor },
			data: { customerStageId: company.customerStageId },
		});
		await expect(
			stages.delete(actor, { id: stage.id, version: stage.version }),
		).rejects.toThrow();
		expect(
			await stages.delete(actor, {
				id: stage.id,
				version: renamedStage.version,
			}),
		).toEqual({ deleted: true });
		expect(await db.customerStage.count({ where: { id: stage.id } })).toBe(0);
		const parent = await groups.save(actor, {
			name,
			parentId: null,
			version: 0,
			position: 0,
		});
		groupIds.push(parent.id);
		const child = await groups.save(actor, {
			name: `${name} child`,
			parentId: parent.id,
			version: 0,
			position: 0,
		});
		groupIds.push(child.id);
		const grandchild = await groups.save(actor, {
			name: `${name} grandchild`,
			parentId: child.id,
			version: 0,
			position: 0,
		});
		groupIds.push(grandchild.id);
		const destination = await groups.save(actor, {
			name: `${name} destination`,
			parentId: null,
			version: 0,
			position: 1,
		});
		groupIds.push(destination.id);
		await expect(
			groups.save(actor, {
				id: parent.id,
				name,
				parentId: destination.id,
				version: parent.version,
				position: 0,
			}),
		).rejects.toThrow();
		expect(
			(await db.customerGroup.findUniqueOrThrow({ where: { id: parent.id } }))
				.parentId,
		).toBeNull();
		await db.customerGroupMembership.create({
			data: { companyId: actor, groupId: destination.id, createdById: actor },
		});
		await expect(
			groups.delete(actor, {
				id: destination.id,
				version: destination.version,
			}),
		).rejects.toThrow();
		expect(
			await db.customerGroupMembership.count({
				where: { companyId: actor, groupId: destination.id },
			}),
		).toBe(1);
		await db.customerGroupMembership.deleteMany({
			where: { companyId: actor, groupId: destination.id },
		});
		expect(
			await groups.delete(actor, {
				id: destination.id,
				version: destination.version,
			}),
		).toEqual({ deleted: true });
		await expect(
			groups.save(actor, {
				name: `${name} too deep`,
				parentId: grandchild.id,
				version: 0,
				position: 0,
			}),
		).rejects.toThrow();
		expect(child.parentId).toBe(parent.id);
		await expect(
			groups.save(actor, {
				id: parent.id,
				name,
				parentId: child.id,
				version: parent.version,
				position: 0,
			}),
		).rejects.toThrow();
		expect(
			(await db.customerGroup.findUniqueOrThrow({ where: { id: parent.id } }))
				.parentId,
		).toBeNull();
		await expect(
			groups.save(actor, {
				name: `${name} CHILD`,
				parentId: parent.id,
				version: 0,
				position: 1,
			}),
		).rejects.toThrow();
		await expect(
			groups.delete(actor, { id: parent.id, version: parent.version }),
		).rejects.toThrow();
		expect(
			await groups.delete(actor, {
				id: grandchild.id,
				version: grandchild.version,
			}),
		).toEqual({ deleted: true });
		expect(
			await groups.delete(actor, { id: child.id, version: child.version }),
		).toEqual({ deleted: true });
		expect(
			await groups.delete(actor, { id: parent.id, version: parent.version }),
		).toEqual({ deleted: true });
		const source = await sources.save(actor, {
			name,
			targets: ["CUSTOMER"],
			enabled: true,
			position: 0,
			version: 0,
		});
		sourceIds.push(source.id);
		expect(
			(await sources.options(actor, { target: "CUSTOMER" })).rows.some(
				(row) => row.id === source.id,
			),
		).toBe(true);
		expect(
			(await sources.options(actor, { target: "DEAL" })).rows.some(
				(row) => row.id === source.id,
			),
		).toBe(false);
		await expect(
			sources.save(actor, {
				name: name.toUpperCase(),
				targets: ["CUSTOMER"],
				enabled: true,
				position: 0,
				version: 0,
			}),
		).rejects.toThrow();
		await db.company.update({
			where: { id: actor },
			data: { leadSource: ` ${name.toUpperCase()} ` },
		});
		await expect(
			sources.save(actor, {
				id: source.id,
				version: source.version,
				name: `${name} renamed`,
				targets: ["CUSTOMER"],
				enabled: true,
				position: 0,
			}),
		).rejects.toThrow();
		await expect(
			sources.delete(actor, { id: source.id, version: source.version }),
		).rejects.toThrow();
		const disabledSource = await sources.save(actor, {
			id: source.id,
			version: source.version,
			name,
			targets: ["CUSTOMER"],
			enabled: false,
			position: 0,
		});
		expect(
			(await sources.options(actor, { target: "CUSTOMER" })).rows.some(
				(row) => row.id === source.id,
			),
		).toBe(false);
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: actor } })).leadSource,
		).toBe(` ${name.toUpperCase()} `);
		await db.company.update({
			where: { id: actor },
			data: { leadSource: company.leadSource },
		});
		await expect(
			sources.delete(actor, { id: source.id, version: source.version }),
		).rejects.toThrow();
		expect(
			await sources.delete(actor, {
				id: source.id,
				version: disabledSource.version,
			}),
		).toEqual({ deleted: true });
		await db.user.create({
			data: {
				id: `${actor}-tag-owner`,
				name: "Other tag owner",
				email: `${actor}-tag-owner@example.invalid`,
			},
		});
		const foreignTag = await db.customerTag.create({
			data: {
				name,
				color: "#000000",
				scope: "PRIVATE",
				ownerId: `${actor}-tag-owner`,
				createdById: `${actor}-tag-owner`,
			},
		});
		tagIds.push(foreignTag.id);
		const privateTag = await tags.save(actor, {
			name,
			color: "#000000",
			scope: "PRIVATE",
			version: 0,
		});
		tagIds.push(privateTag.id);
		const teamTag = await tags.save(actor, {
			name,
			color: "#000000",
			scope: "COMPANY",
			version: 0,
		});
		tagIds.push(teamTag.id);
		const visibleTags = await tags.options(actor);
		expect(visibleTags.some((row) => row.id === foreignTag.id)).toBe(false);
		expect(visibleTags.some((row) => row.id === privateTag.id)).toBe(true);
		expect(visibleTags.some((row) => row.id === teamTag.id)).toBe(true);
		await expect(
			tags.save(actor, {
				name: name.toUpperCase(),
				color: "#000000",
				scope: "PRIVATE",
				version: 0,
			}),
		).rejects.toThrow();
		await expect(
			tags.save(actor, {
				id: foreignTag.id,
				name: `${name} changed`,
				color: "#000000",
				scope: "PRIVATE",
				version: foreignTag.version,
			}),
		).rejects.toThrow();
		await expect(
			tags.delete(actor, "PRIVATE", {
				id: foreignTag.id,
				version: foreignTag.version,
			}),
		).rejects.toThrow();
		expect(
			(await db.customerTag.findUniqueOrThrow({ where: { id: foreignTag.id } }))
				.name,
		).toBe(name);
		await db.customerTagAssignment.create({
			data: { companyId: actor, tagId: privateTag.id, createdById: actor },
		});
		await expect(
			tags.delete(actor, "PRIVATE", {
				id: privateTag.id,
				version: privateTag.version,
			}),
		).rejects.toThrow();
		await db.customerTagAssignment.delete({
			where: { companyId_tagId: { companyId: actor, tagId: privateTag.id } },
		});
		expect(
			await tags.delete(actor, "PRIVATE", {
				id: privateTag.id,
				version: privateTag.version,
			}),
		).toEqual({ deleted: true });
	} finally {
		await db.company.update({
			where: { id: actor },
			data: {
				businessTypeId: company.businessTypeId,
				customerStageId: company.customerStageId,
				leadSource: company.leadSource,
			},
		});
		await db.customerBusinessType.deleteMany({ where: { id: { in: ids } } });
		await db.customerStage.deleteMany({ where: { id: { in: stageIds } } });
		await db.customerGroup.updateMany({
			where: { id: { in: groupIds } },
			data: { parentId: null },
		});
		await db.customerGroupMembership.deleteMany({
			where: { groupId: { in: groupIds } },
		});
		await db.customerGroup.deleteMany({ where: { id: { in: groupIds } } });
		await db.customerSource.deleteMany({ where: { id: { in: sourceIds } } });
		await db.customerTagAssignment.deleteMany({
			where: { tagId: { in: tagIds } },
		});
		await db.customerTag.deleteMany({ where: { id: { in: tagIds } } });
		await db.user.deleteMany({ where: { id: `${actor}-tag-owner` } });
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants === null ? Prisma.JsonNull : role.grants },
		});
	}
	expect(
		await db.customerBusinessType.count({ where: { id: { in: ids } } }),
	).toBe(0);
	expect(
		await db.customerSource.count({ where: { id: { in: sourceIds } } }),
	).toBe(0);
	expect(
		await db.customerGroup.count({ where: { id: { in: groupIds } } }),
	).toBe(0);
	expect(
		await db.customerStage.count({ where: { id: { in: stageIds } } }),
	).toBe(0);
	expect(
		await db.customerTagAssignment.count({ where: { tagId: { in: tagIds } } }),
	).toBe(0);
	expect(await db.customerTag.count({ where: { id: { in: tagIds } } })).toBe(0);
	expect(await db.user.count({ where: { id: `${actor}-tag-owner` } })).toBe(0);
}
