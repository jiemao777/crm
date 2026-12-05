import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ProductCatalogService } from "../src/products/product-catalog.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";
import { verifyProductCatalogHttp } from "./support/product-catalog-http";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(database.hostname !== "127.0.0.1" ||
		database.port !== "55441" ||
		database.pathname !== "/crm_access_control_20261006")
)
	throw new Error("Dedicated product database required");

let cleanWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	if (isOwnedTestDatabase())
		cleanWorkspace = await createOwnedCustomerWorkspace();
});
afterAll(async () => {
	await cleanWorkspace?.();
});

test("product updates preserve omitted code and recheck separate code permission, version and revocation", async () => {
	const actor = `product-update-${randomUUID()}`;
	const other = `${actor}-other`;
	const originalPolicy = await db.accessPolicy.findUniqueOrThrow({
		where: { id: WORKSPACE_ID },
	});
	const service = new ProductCatalogService(db);
	const grants = [
		{ resource: "product", action: "read", scope: "all" },
		{ resource: "product", action: "update", scope: "all" },
	];
	try {
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: true },
		});
		await db.user.create({
			data: { id: actor, name: actor, email: `${actor}@example.test` },
		});
		await db.member.create({
			data: {
				id: actor,
				organizationId: WORKSPACE_ID,
				userId: actor,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessRole.create({ data: { id: actor, name: actor, grants } });
		await db.accessMember.create({ data: { userId: actor, roleIds: [actor] } });
		await db.productCatalogEntry.create({
			data: {
				id: actor,
				organizationId: WORKSPACE_ID,
				code: actor,
				normalizedCode: actor.toLowerCase(),
				name: "Original",
				description: "Product description",
				notes: "Product notes",
				link: "https://example.test/product",
			},
		});
		await db.organization.create({
			data: {
				id: other,
				name: "Other product fixture",
				slug: other,
				createdAt: new Date(),
			},
		});
		await db.productCatalogEntry.create({
			data: {
				id: other,
				organizationId: other,
				code: actor,
				normalizedCode: actor.toLowerCase(),
				name: "Other organization",
			},
		});
		const listed = await service.list(actor, { q: actor, pageSize: 1 });
		const detail = await service.detail(actor, { id: actor });
		expect(detail.description).toBe("Product description");
		expect(detail.notes).toBe("Product notes");
		expect(detail.link).toBe("https://example.test/product");
		expect(detail).not.toHaveProperty("organizationId");
		expect(detail).not.toHaveProperty("normalizedCode");
		await expect(service.detail(actor, { id: other })).rejects.toThrow(
			"产品不存在",
		);
		await expect(
			service.detail(actor, { id: `${actor}-missing` }),
		).rejects.toThrow("产品不存在");
		expect(listed.total).toBe(1);
		expect(listed.rows.map((row) => row.id)).toEqual([actor]);
		expect(
			(await service.list(actor, { q: actor, page: 2, pageSize: 1 })).rows,
		).toEqual([]);
		const input = {
			customAttributes: [
				{ name: "Material", value: " Nomex\n " },
				{ name: "Material", value: "" },
			],
			mode: "update" as const,
			id: actor,
			version: 1,
			information: { name: "Updated", model: "Tube" },
		};
		const saved = await service.update(actor, input);
		await expect(
			service.update(actor, { ...input, id: other }),
		).rejects.toThrow("产品不存在");
		expect(saved.code).toBe(actor);
		expect(saved.version).toBe(2);
		expect(saved.model).toBe("Tube");
		expect(saved.customAttributes).toEqual(input.customAttributes);
		expect(
			(await service.detail(actor, { id: actor })).customAttributes,
		).toEqual(input.customAttributes);
		await expect(service.update(actor, input)).rejects.toThrow("产品已更新");
		const change = {
			...input,
			version: 2,
			information: { name: "Updated", code: `${actor}-new` },
		};
		await expect(service.update(actor, change)).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		expect(
			(await db.productCatalogEntry.findUniqueOrThrow({ where: { id: actor } }))
				.version,
		).toBe(2);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					...grants,
					{ resource: "product", action: "edit_code_update", scope: "all" },
				],
			},
		});
		const renamed = await service.update(actor, change);
		expect(renamed.code).toBe(`${actor}-new`);
		expect(renamed.normalizedCode).toBe(`${actor}-new`.toLowerCase());
		expect(renamed.version).toBe(3);
		const brokenAudit = new Proxy(db, {
			get(target, key) {
				if (key !== "$transaction") return Reflect.get(target, key);
				return (
					callback: (tx: unknown) => Promise<unknown>,
					options: Parameters<typeof db.$transaction>[1],
				) =>
					target.$transaction(
						(tx) =>
							callback(
								new Proxy(tx, {
									get(transaction, property) {
										if (property !== "accessAudit")
											return Reflect.get(transaction, property);
										return {
											create: async () => {
												throw new Error("Injected product audit failure");
											},
										};
									},
								}),
							),
						options,
					);
			},
		});
		await expect(
			new ProductCatalogService(brokenAudit).update(actor, {
				...input,
				version: 3,
				customs: { hsCode: "000001", rebateRate: "13.000001" },
				customAttributes: [{ name: "Must roll back", value: "Discard" }],
				information: {
					name: "Must roll back",
					code: `${actor}-rollback`,
					model: "Must roll back",
				},
			}),
		).rejects.toThrow("Injected product audit failure");
		const afterFailure = await db.productCatalogEntry.findUniqueOrThrow({
			where: { id: actor },
		});
		expect({
			...afterFailure,
			costPrice: afterFailure.costPrice?.toString() ?? null,
		}).toEqual(renamed);
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "product.update" },
			}),
		).toBe(2);
		const competing = await Promise.allSettled([
			service.update(actor, {
				...input,
				version: 3,
				information: { name: "Concurrent A" },
			}),
			service.update(actor, {
				...input,
				version: 3,
				information: { name: "Concurrent B" },
			}),
		]);
		expect(
			competing.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			competing.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		expect(
			(await db.productCatalogEntry.findUniqueOrThrow({ where: { id: actor } }))
				.version,
		).toBe(4);
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "product.update" },
			}),
		).toBe(3);
		await verifyProductCatalogHttp(actor);
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		await expect(service.detail(actor, { id: actor })).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		await expect(service.list(actor, { q: actor })).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		await expect(
			service.update(actor, { ...input, version: 3 }),
		).rejects.toThrow("没有执行此产品操作的权限");
		await db.user.update({
			where: { id: actor },
			data: { disabledAt: new Date() },
		});
		await expect(service.detail(actor, { id: actor })).rejects.toThrow("停用");
		await expect(
			service.update(actor, { ...input, version: 3 }),
		).rejects.toThrow("停用");
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "product.update" },
			}),
		).toBe(4);
	} finally {
		await db.$transaction(async (tx) => {
			await tx.productCatalogEntry.deleteMany({
				where: { id: { in: [actor, other] } },
			});
			await tx.organization.deleteMany({ where: { id: other } });
			await tx.accessAudit.deleteMany({ where: { actorId: actor } });
			await tx.accessMember.deleteMany({ where: { userId: actor } });
			await tx.accessRole.deleteMany({ where: { id: actor } });
			await tx.user.deleteMany({ where: { id: actor } });
			await tx.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: originalPolicy.enabled },
			});
		});
		expect(await db.productCatalogEntry.count({ where: { id: actor } })).toBe(
			0,
		);
	}
});
