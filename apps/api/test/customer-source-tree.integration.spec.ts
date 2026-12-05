import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { resolveCustomerSourceValue } from "../src/companies/customer-source-value";
import { CustomerSourcesService } from "../src/companies/customer-sources.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const namespace = `source-tree-${randomUUID()}`;
const owner = namespace + "-owner";
const member = namespace + "-member";
const service = new CustomerSourcesService(db, new AccessService(db));
let createdWorkspace = false;

beforeAll(async () => {
	createdWorkspace = !(await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
	}));
	if (createdWorkspace)
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: namespace,
				slug: namespace,
				createdAt: new Date(),
			},
		});
	for (const [id, role] of [
		[owner, "owner"],
		[member, "member"],
	] as const) {
		await db.user.create({
			data: {
				id,
				name: id,
				email: id + "@example.test",
				emailVerified: true,
				updatedAt: new Date(),
			},
		});
		await db.member.create({
			data: {
				id,
				organizationId: WORKSPACE_ID,
				userId: id,
				role,
				createdAt: new Date(),
			},
		});
	}
});

afterAll(async () => {
	await db.customerSource.deleteMany({
		where: { createdById: owner, parentId: { not: null } },
	});
	await db.customerSource.deleteMany({ where: { createdById: owner } });
	await db.accessAudit.deleteMany({ where: { actorId: owner } });
	await db.member.deleteMany({ where: { userId: { in: [owner, member] } } });
	await db.user.deleteMany({ where: { id: { in: [owner, member] } } });
	if (createdWorkspace)
		await db.organization.delete({ where: { id: WORKSPACE_ID } });
});

const draft = (label: string) => ({
	name: namespace + label,
	version: 0,
	targets: ["CUSTOMER" as const],
	enabled: true,
	position: 0,
});

test("adds the verified presets once and preserves workspace settings", async () => {
	await expect(service.addOkkiSources(member)).rejects.toThrow();
	const existing = await service.save(owner, {
		...draft("-existing"),
		position: 90,
	});
	const first = await service.addOkkiSources(owner);
	expect(first.added).toBe(45);
	expect(await service.addOkkiSources(owner)).toEqual({ added: 0 });
	const options = await service.options(owner, { target: "CUSTOMER" });
	const parent = options.rows.find((row) => row.name === "阿里巴巴");
	expect(options.rows.find((row) => row.name === "阿里询盘")?.parentId).toBe(
		parent?.id,
	);
	expect(options.rows).toContainEqual(
		expect.objectContaining({ id: existing.id, position: 90 }),
	);
});

test("persists two source levels and preserves the legacy root list and effective source visibility", async () => {
	const root = await service.save(owner, draft("-visibility"));
	const child = await service.save(owner, {
		...draft("-nested"),
		parent: root,
	});
	await expect(
		service.save(owner, { ...draft("-nested-again"), parent: child }),
	).rejects.toThrow("两级");
	await expect(
		service.save(member, { ...draft("-forbidden"), parent: root }),
	).rejects.toThrow();
	const tree = await service.tree(owner);
	expect(tree.find((row) => row.id === child.id)?.parentId).toBe(root.id);
	const old = await service.list(owner, {
		q: namespace,
		page: 1,
		pageSize: 50,
	});
	expect(old.rows.map((row) => row.id)).toContain(root.id);
	expect(old.rows.map((row) => row.id)).not.toContain(child.id);
	expect(
		(await service.options(owner, { target: "CUSTOMER" })).rows.map(
			(row) => row.id,
		),
	).toContain(child.id);
	const hidden = await service.save(owner, { ...root, enabled: false });
	expect(
		(await service.options(owner, { target: "CUSTOMER" })).rows.map(
			(row) => row.id,
		),
	).not.toContain(child.id);
	await expect(
		resolveCustomerSourceValue(db, child.name, "CUSTOMER"),
	).rejects.toThrow("停用");
	expect(
		await resolveCustomerSourceValue(db, child.name, "CUSTOMER", child.name),
	).toBe(child.name);
	await expect(
		service.save(owner, { ...draft("-stale-parent"), parent: root }),
	).rejects.toThrow("变更");
	const visible = await service.save(owner, { ...hidden, enabled: true });
	expect(await resolveCustomerSourceValue(db, child.name, "CUSTOMER")).toBe(
		child.name,
	);
	await expect(service.delete(owner, visible)).rejects.toThrow("子级");
	await service.save(owner, { ...child, enabled: false });
	await expect(
		resolveCustomerSourceValue(db, child.name, "CUSTOMER"),
	).rejects.toThrow("停用");
});

test("reordering requires the complete versioned sibling set and rolls back competing changes", async () => {
	const parent = await service.save(owner, draft("-sorting"));
	const first = await service.save(owner, { ...draft("-first"), parent });
	const second = await service.save(owner, {
		...draft("-second"),
		parent,
		position: 1,
	});
	await expect(
		service.reorder(owner, { parentId: parent.id, rows: [second] }),
	).rejects.toThrow("变更");
	await expect(
		service.reorder(owner, { parentId: parent.id, rows: [parent, second] }),
	).rejects.toThrow("变更");
	const requests = await Promise.allSettled(
		[0, 1].map(() =>
			service.reorder(owner, { parentId: parent.id, rows: [second, first] }),
		),
	);
	expect(
		requests.filter((result) => result.status === "fulfilled"),
	).toHaveLength(1);
	expect(
		requests.filter((result) => result.status === "rejected"),
	).toHaveLength(1);
	const children = (await service.tree(owner)).filter(
		(source) => source.parentId === parent.id,
	);
	expect(children.map((row) => [row.id, row.position, row.version])).toEqual([
		[second.id, 0, second.version + 1],
		[first.id, 1, first.version + 1],
	]);
});

test("inserts at an occupied position and shifts only siblings while preserving their order", async () => {
	const parent = await service.save(owner, draft("-automatic-order-parent"));
	const first = await service.save(owner, { ...draft("-automatic-a"), parent });
	const second = await service.save(owner, {
		...draft("-automatic-b"),
		parent,
		position: 1,
	});
	const before = await service.tree(owner);
	const roots = before.filter((row) => row.parentId === null);
	const inserted = await service.save(owner, {
		...draft("-automatic-z"),
		parent,
		position: 0,
	});
	const afterInsert = await service.tree(owner);
	expect(afterInsert.filter((row) => row.parentId === null)).toEqual(roots);
	expect(
		afterInsert
			.filter((row) => row.parentId === parent.id)
			.map(({ id, position, version }) => [id, position, version]),
	).toEqual([
		[inserted.id, 0, inserted.version],
		[first.id, 1, first.version + 1],
		[second.id, 2, second.version + 1],
	]);
	const moved = await service.save(owner, { ...inserted, position: 2 });
	const afterMove = (await service.tree(owner)).filter(
		(row) => row.parentId === parent.id,
	);
	expect(afterMove.map(({ id, position }) => [id, position])).toEqual([
		[first.id, 0],
		[second.id, 1],
		[moved.id, 2],
	]);
	const top = await service.save(owner, draft("-automatic-first-root"));
	const finalTree = await service.tree(owner);
	expect(
		finalTree.filter((row) => row.parentId === null).map((row) => row.id),
	).toEqual([top.id, ...roots.map((root) => root.id)]);
	expect(finalTree.filter((row) => row.parentId === parent.id)).toEqual(
		afterMove,
	);
});

test("scope changes preserve the parent and child target relationship", async () => {
	const root = await service.save(owner, {
		...draft("-scope-parent"),
		targets: ["CUSTOMER", "DEAL"],
	});
	const child = await service.save(owner, {
		...draft("-scope-child"),
		parent: root,
	});
	await expect(
		service.save(owner, { ...child, targets: ["LEAD"] }),
	).rejects.toThrow("必须属于一级来源");
	await expect(
		service.save(owner, { ...root, targets: ["DEAL"] }),
	).rejects.toThrow("请先调整子级来源");
	const changed = await service.save(owner, { ...child, targets: ["DEAL"] });
	await service.save(owner, { ...root, targets: ["DEAL"] });
	expect(
		(await service.options(owner, { target: "CUSTOMER" })).rows.map(
			(row) => row.id,
		),
	).not.toContain(child.id);
	expect(
		(await service.options(owner, { target: "DEAL" })).rows.map(
			(row) => row.id,
		),
	).toContain(child.id);
	await expect(
		service.save(owner, { ...changed, targets: ["CUSTOMER"] }),
	).rejects.toThrow("必须属于一级来源");
});
