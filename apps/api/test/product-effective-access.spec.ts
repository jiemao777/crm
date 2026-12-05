import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { type AccessGrant, RESOURCE_ACTIONS } from "@crm/db/access-policy";
import { AccessService } from "../src/access/access.service";
import { authorizeProduct } from "../src/products/product-access";

function database(
	grants: AccessGrant[],
	{ role = "member", enabled = true, disabled = false } = {},
) {
	return {
		member: { findUnique: async () => ({ role }) },
		user: {
			findUnique: async () => ({ disabledAt: disabled ? new Date() : null }),
		},
		accessPolicy: { findUnique: async () => ({ enabled, version: 1 }) },
		accessMember: {
			findUnique: async () => ({
				roleIds: ["product-role"],
				teamIds: [],
				managedTeamIds: [],
				version: 1,
			}),
		},
		accessRole: {
			findMany: async () => [{ id: "product-role", name: "产品角色", grants }],
		},
	} as unknown as Db;
}

const read: AccessGrant = {
	resource: "product",
	action: "read",
	scope: "all",
};

test("a product reader can read but cannot gain any product write capability", async () => {
	const db = database([read]);
	const access = await new AccessService(db).effective("reader");
	expect(access.grants.filter((grant) => grant.resource === "product")).toEqual(
		[read],
	);
	await expect(authorizeProduct(db, "reader", "read")).resolves.toBeUndefined();
	for (const action of RESOURCE_ACTIONS.product.filter(
		(value) => value !== "read",
	))
		await expect(authorizeProduct(db, "reader", action)).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
});

test("members without a product grant cannot read the product catalogue", async () => {
	await expect(
		authorizeProduct(database([]), "member", "read"),
	).rejects.toThrow("没有执行此产品操作的权限");
});

test("product editing does not imply code editing or catalogue management", async () => {
	const db = database([read, { ...read, action: "update" }]);
	await expect(
		authorizeProduct(db, "editor", "update"),
	).resolves.toBeUndefined();
	for (const action of [
		"edit_code_update",
		"edit_code_create",
		"manage",
	] as const)
		await expect(authorizeProduct(db, "editor", action)).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
});

test("owners and administrators retain every product capability", async () => {
	for (const role of ["owner", "admin"]) {
		const db = database([], { role });
		for (const action of RESOURCE_ACTIONS.product)
			await expect(authorizeProduct(db, role, action)).resolves.toBeUndefined();
	}
});

test("disabled policy retains compatibility without fabricating role grants", async () => {
	const db = database([], { enabled: false });
	const access = await new AccessService(db).effective("member");
	expect(access.grants.filter((grant) => grant.resource === "product")).toEqual(
		[],
	);
	await expect(
		authorizeProduct(db, "member", "update"),
	).resolves.toBeUndefined();
});

test("a disabled account cannot use an otherwise valid product grant", async () => {
	const db = database([read], { disabled: true });
	await expect(authorizeProduct(db, "reader", "read")).rejects.toThrow(
		"该账号已停用",
	);
});
