import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { CustomerBusinessTypesService } from "../src/companies/customer-business-types.service";
import { customerGroupSaveInput } from "../src/companies/customer-groups.contracts";
import { CustomerGroupsService } from "../src/companies/customer-groups.service";
import { customerSourceSaveInput } from "../src/companies/customer-sources.contracts";
import { CustomerSourcesService } from "../src/companies/customer-sources.service";
import { CustomerStagesService } from "../src/companies/customer-stages.service";

test("customer dictionaries preserve empty defaults, ordering, usage and version boundaries", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned disposable database required");
	const actor = `configuration-${randomUUID()}`;
	await db.user.create({
		data: {
			id: actor,
			name: "Owned configuration verifier",
			email: `${actor}@example.test`,
		},
	});
	await ensureWorkspaceMembership(actor);
	await db.member.update({
		where: {
			organizationId_userId: { organizationId: WORKSPACE_ID, userId: actor },
		},
		data: { role: "owner" },
	});
	const access = new AccessService(db);
	const groups = new CustomerGroupsService(db, access);
	const sources = new CustomerSourcesService(db, access);
	const stages = new CustomerStagesService(db, access);
	const types = new CustomerBusinessTypesService(db, access);
	expect(await types.options(actor)).toEqual([]);
	expect(await groups.list(actor)).toEqual([]);
	expect(await stages.options(actor)).toEqual([]);
	expect(await sources.options(actor, { target: "CUSTOMER" })).toEqual({
		rows: [],
		configured: false,
	});
	expect(await db.customerPoolSettings.count()).toBe(0);
	const company = await db.company.create({
		data: { name: "Owned default profile", ownerId: actor },
	});
	expect(company.customerStageId).toBeNull();
	expect(company.leadSource).toBeNull();
	expect(company.businessTypeId).toBeNull();
	expect(
		await db.customerGroupMembership.count({
			where: { companyId: company.id },
		}),
	).toBe(0);
	const groupA = await groups.save(
		actor,
		customerGroupSaveInput.parse({ name: "Zeta", position: 3 }),
	);
	const groupB = await groups.save(
		actor,
		customerGroupSaveInput.parse({ name: "Alpha", position: 3 }),
	);
	const child = await groups.save(
		actor,
		customerGroupSaveInput.parse({
			name: "Child",
			parentId: groupA.id,
			position: 4,
		}),
	);
	expect((await groups.list(actor)).map((row) => row.id)).toEqual([
		groupB.id,
		groupA.id,
		child.id,
	]);
	await expect(
		groups.delete(actor, { id: groupA.id, version: groupA.version }),
	).rejects.toThrow("子分组");
	await db.customerGroupMembership.create({
		data: { groupId: groupB.id, companyId: company.id, createdById: actor },
	});
	await expect(
		groups.delete(actor, { id: groupB.id, version: groupB.version }),
	).rejects.toThrow("客户关联");
	const moved = await groups.save(
		actor,
		customerGroupSaveInput.parse({
			id: groupB.id,
			version: groupB.version,
			name: groupB.name,
			position: 8,
		}),
	);
	expect((await groups.list(actor)).map((row) => row.id)).toEqual([
		groupA.id,
		child.id,
		groupB.id,
	]);
	await expect(
		groups.delete(actor, { id: groupB.id, version: groupB.version }),
	).rejects.toThrow("已更新");
	expect(
		(await db.customerGroup.findUniqueOrThrow({ where: { id: groupB.id } }))
			.version,
	).toBe(moved.version);
	const stageA = await stages.save(actor, {
		mode: "create",
		name: "Initial",
		color: "#000000",
	});
	const stageB = await stages.save(actor, {
		mode: "create",
		name: "Next",
		color: "#bc5959",
	});
	expect(stageA.position).toBe(0);
	expect(stageB.position).toBe(1);
	expect((await stages.options(actor)).map((row) => row.id)).toEqual([
		stageA.id,
		stageB.id,
	]);
	expect(
		(await stages.list(actor, { q: "", page: 2, pageSize: 1 })).rows.map(
			(row) => row.id,
		),
	).toEqual([stageB.id]);
	await db.company.update({
		where: { id: company.id },
		data: { customerStageId: stageA.id },
	});
	await expect(
		stages.delete(actor, { id: stageA.id, version: stageA.version }),
	).rejects.toThrow("已被使用");
	const renamedStage = await stages.save(actor, {
		mode: "update",
		id: stageA.id,
		version: stageA.version,
		name: "Renamed",
		color: "#209890",
	});
	await expect(
		stages.delete(actor, { id: stageA.id, version: stageA.version }),
	).rejects.toThrow("已更新");
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: company.id } }))
			.customerStageId,
	).toBe(stageA.id);
	const originalSourceA = await sources.save(
		actor,
		customerSourceSaveInput.parse({
			name: "Zeta source",
			targets: ["CUSTOMER"],
			position: 2,
		}),
	);
	const sourceB = await sources.save(
		actor,
		customerSourceSaveInput.parse({
			name: "Alpha source",
			targets: ["CUSTOMER"],
			position: 2,
		}),
	);
	const sourceA = await db.customerSource.findUniqueOrThrow({
		where: { id: originalSourceA.id },
	});
	expect(sourceA.position).toBe(3);
	expect(sourceA.version).toBe(originalSourceA.version + 1);
	expect(sourceA.enabled).toBe(true);
	expect(
		(await sources.options(actor, { target: "CUSTOMER" })).rows.map(
			(row) => row.id,
		),
	).toEqual([sourceB.id, sourceA.id]);
	expect(
		(await sources.list(actor, { q: "", page: 2, pageSize: 1 })).rows.map(
			(row) => row.id,
		),
	).toEqual([sourceA.id]);
	await db.company.update({
		where: { id: company.id },
		data: { leadSource: "  ZETA SOURCE  " },
	});
	await expect(
		sources.delete(actor, { id: sourceA.id, version: sourceA.version }),
	).rejects.toThrow("已被客户使用");
	await expect(
		sources.save(actor, { ...sourceA, name: "Changed source" }),
	).rejects.toThrow("已被客户使用");
	const disabled = await sources.save(actor, {
		...sourceA,
		enabled: false,
		position: 0,
	});
	const options = await sources.options(actor, { target: "CUSTOMER" });
	expect(options.configured).toBe(true);
	expect(options.rows.map((row) => row.id)).toEqual([sourceB.id]);
	expect(
		(await sources.list(actor, { q: "", page: 1, pageSize: 50 })).rows.map(
			(row) => row.id,
		),
	).toEqual([sourceA.id, sourceB.id]);
	await expect(
		sources.delete(actor, { id: sourceA.id, version: sourceA.version }),
	).rejects.toThrow("已更新");
	await expect(
		sources.save(
			actor,
			customerSourceSaveInput.parse({
				name: "ALPHA SOURCE",
				targets: ["CUSTOMER"],
			}),
		),
	).rejects.toThrow("已存在");
	expect(await db.customerSource.count()).toBe(2);
	await db.company.update({
		where: { id: company.id },
		data: { leadSource: null, customerStageId: null },
	});
	await db.customerGroupMembership.deleteMany({
		where: { companyId: company.id },
	});
	expect(
		await sources.delete(actor, { id: sourceA.id, version: disabled.version }),
	).toEqual({ deleted: true });
	expect(
		await stages.delete(actor, {
			id: stageA.id,
			version: renamedStage.version,
		}),
	).toEqual({ deleted: true });
	expect(
		await groups.delete(actor, { id: child.id, version: child.version }),
	).toEqual({ deleted: true });
	expect(
		await groups.delete(actor, { id: groupA.id, version: groupA.version }),
	).toEqual({ deleted: true });
	expect(
		await groups.delete(actor, { id: groupB.id, version: moved.version }),
	).toEqual({ deleted: true });
	expect(await db.customerGroup.count()).toBe(0);
	expect(await db.customerPoolSettings.count()).toBe(0);
	const typeA = await types.save(actor, {
		mode: "create",
		name: "Type A",
		position: 9,
	});
	const typeB = await types.save(actor, {
		mode: "create",
		name: "Type B",
		position: 1,
	});
	expect((await types.options(actor)).map((row) => row.id)).toEqual([
		typeB.id,
		typeA.id,
	]);
	await db.company.update({
		where: { id: company.id },
		data: { businessTypeId: typeA.id },
	});
	await expect(
		types.delete(actor, { id: typeA.id, version: typeA.version }),
	).rejects.toThrow("已被使用");
	const updatedType = await types.save(actor, {
		mode: "update",
		id: typeA.id,
		version: typeA.version,
		name: "Type A renamed",
		position: 0,
	});
	expect((await types.options(actor)).map((row) => row.id)).toEqual([
		typeA.id,
		typeB.id,
	]);
	await expect(
		types.delete(actor, { id: typeA.id, version: typeA.version }),
	).rejects.toThrow("已更新");
	await db.company.update({
		where: { id: company.id },
		data: { businessTypeId: null },
	});
	expect(
		await types.delete(actor, { id: typeA.id, version: updatedType.version }),
	).toEqual({ deleted: true });
	const reader = `${actor}-reader`;
	await db.user.create({
		data: {
			id: reader,
			name: "Owned configuration reader",
			email: `${reader}@example.test`,
		},
	});
	await ensureWorkspaceMembership(reader);
	await db.member.update({
		where: {
			organizationId_userId: { organizationId: WORKSPACE_ID, userId: reader },
		},
		data: { role: "member" },
	});
	await expect(
		groups.save(reader, customerGroupSaveInput.parse({ name: "Denied group" })),
	).rejects.toThrow();
	await expect(
		sources.save(
			reader,
			customerSourceSaveInput.parse({
				name: "Denied source",
				targets: ["CUSTOMER"],
			}),
		),
	).rejects.toThrow();
	await expect(
		stages.save(reader, {
			mode: "create",
			name: "Denied stage",
			color: "#000000",
		}),
	).rejects.toThrow();
	await expect(
		types.save(reader, { mode: "create", name: "Denied type", position: 0 }),
	).rejects.toThrow();
	expect(await db.customerGroup.count()).toBe(0);
	expect(await db.customerSource.count()).toBe(1);
	expect(await db.customerStage.count()).toBe(1);
	expect(await db.customerBusinessType.count()).toBe(1);
}, 30000);
