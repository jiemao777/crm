import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessGrant } from "@crm/db/access-policy";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";

function memberAccess(
	actions: AccessGrant["action"][],
	enabled = true,
): AccessService {
	const grants = actions.map((action) => ({
		resource: "purchase_order",
		action,
		scope:
			action === "approve" || (action === "read" && actions.includes("approve"))
				? "all"
				: "own",
	}));
	return new AccessService({
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled }) },
		accessMember: { findUnique: async () => ({ roleIds: ["role"] }) },
		accessRole: { findMany: async () => [{ id: "role", grants }] },
	} as unknown as Db);
}

test("allows authorized purchase approvers to reach the transition without customer or purchase edit rights", async () => {
	const access = memberAccess(["read", "approve"]);
	expect(
		await access.requestContext("buyer", "purchaseOrders.transition", true),
	).toMatchObject({ resource: "purchase_order", scopes: {} });
	await expect(
		access.requestContext("buyer", "purchaseOrders.save", true),
	).rejects.toBeInstanceOf(ForbiddenException);
	await expect(
		access.requestContext("buyer", "purchaseOrders.submit", true),
	).rejects.toBeInstanceOf(ForbiddenException);
	await expect(
		access.requestContext("buyer", "mutationWithoutPermission.write", true),
	).rejects.toBeInstanceOf(ForbiddenException);
});

test("allows pure procurement operators to create and submit within their service-enforced scope", async () => {
	const access = memberAccess(["read", "create", "update"]);
	for (const path of ["purchaseOrders.save", "purchaseOrders.submit"]) {
		expect(await access.requestContext("buyer", path, true)).toMatchObject({
			resource: "purchase_order",
			scopes: {},
		});
	}
});

test("requires purchase read even when the generic data access policy is disabled", async () => {
	await expect(
		memberAccess(["read"], false).requestContext(
			"buyer",
			"purchaseOrders.detail",
			false,
		),
	).resolves.toMatchObject({ resource: "purchase_order" });
	const access = memberAccess(["approve"], false);
	await expect(
		access.requestContext("buyer", "purchaseOrders.detail", false),
	).rejects.toBeInstanceOf(ForbiddenException);
	await expect(
		access.requestContext("buyer", "purchaseOrders.transition", true),
	).rejects.toBeInstanceOf(ForbiddenException);
});
