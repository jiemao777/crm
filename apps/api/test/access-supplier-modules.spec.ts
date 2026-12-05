import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessGrant } from "@crm/db/access-policy";
import { AccessService } from "../src/access/access.service";

function fixture(
	grants: Array<{ resource: string; action: string; scope: string }>,
) {
	const known: Record<string, unknown> = {
		$queryRaw: async () => [{ available: false }],
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: {
			findUnique: async () => ({
				roleIds: ["role"],
				teamIds: [],
				managedTeamIds: [],
			}),
		},
		accessRole: { findMany: async () => [{ grants }] },
	};
	const empty = {
		findUnique: async () => null,
		findFirst: async () => null,
		findMany: async () => [],
		count: async () => 0,
	};
	const tx = new Proxy(known, {
		get: (target, key) => (key in target ? target[key as string] : empty),
	});
	known.$transaction = async (
		callback: (value: typeof tx) => Promise<unknown>,
	) => callback(tx);
	const db = tx as unknown as Db;
	return new AccessService(db);
}

const supplierMaintainer: AccessGrant[] = [
	{ resource: "supplier", action: "read", scope: "all" },
	{ resource: "supplier", action: "create", scope: "all" },
	{ resource: "supplier", action: "update", scope: "all" },
	{ resource: "supplier_contact", action: "read", scope: "all" },
	{ resource: "supplier_contact", action: "update", scope: "all" },
	{ resource: "supplier_quote", action: "create", scope: "all" },
	{ resource: "payment_request", action: "read", scope: "own" },
	{ resource: "payment_request", action: "update", scope: "own" },
];

test("workspace supplier directory access adds only the supplier read grant", async () => {
	const previous = process.env.SUPPLIER_DIRECTORY_READ_FOR_MEMBERS;
	try {
		process.env.SUPPLIER_DIRECTORY_READ_FOR_MEMBERS = "true";
		const access = fixture([]);
		expect((await access.effective("actor")).grants).toEqual([
			{ resource: "supplier", action: "read", scope: "all" },
		]);
		for (const path of ["suppliers.list", "suppliers.detail"])
			await expect(
				access.requestContext("actor", path, false),
			).resolves.toBeDefined();
		await expect(
			access.requestContext("actor", "suppliers.save", true),
		).rejects.toThrow();
		const maintainer = fixture(supplierMaintainer);
		expect((await maintainer.effective("actor")).grants).toEqual(
			supplierMaintainer,
		);
	} finally {
		if (previous === undefined)
			delete process.env.SUPPLIER_DIRECTORY_READ_FOR_MEMBERS;
		else process.env.SUPPLIER_DIRECTORY_READ_FOR_MEMBERS = previous;
	}
});

test("supplier writes use supplier grants without customer update", async () => {
	const access = fixture(supplierMaintainer);
	for (const path of [
		"suppliers.list",
		"suppliers.detail",
		"suppliers.save",
		"suppliers.saveContact",
		"suppliers.addQuote",
		"paymentRequests.deleteDocument",
	]) {
		const mutation = !["suppliers.list", "suppliers.detail"].includes(path);
		await expect(
			access.requestContext("actor", path, mutation),
		).resolves.toBeDefined();
	}
});

test("supplier deletes, unknown procedures and missing reads are refused", async () => {
	const access = fixture(supplierMaintainer);
	for (const path of [
		"suppliers.remove",
		"suppliers.removeContact",
		"suppliers.saveBank",
		"suppliers.unknown",
	])
		await expect(access.requestContext("actor", path, true)).rejects.toThrow(
			"没有执行此供应商操作的权限",
		);
	const noRead = fixture(
		supplierMaintainer.filter((grant) => grant.resource !== "supplier"),
	);
	await expect(
		noRead.requestContext("actor", "suppliers.list", false),
	).rejects.toThrow("没有执行此供应商操作的权限");
	await expect(
		access.requestContext("actor", "suppliers.save", false),
	).rejects.toThrow("没有执行此供应商操作的权限");
});

test("other unmapped writes still require customer update", async () => {
	await expect(
		fixture(supplierMaintainer).requestContext(
			"actor",
			"deals.updateOrder",
			true,
		),
	).rejects.toThrow("没有执行此操作的权限");
	await expect(
		fixture([
			...supplierMaintainer,
			{ resource: "company", action: "update", scope: "own" },
		]).requestContext("actor", "deals.updateOrder", true),
	).resolves.toBeDefined();
});
