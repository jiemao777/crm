import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessService } from "../src/access/access.service";
import {
	companyCreateInput,
	companyUpdateArgs,
} from "../src/companies/companies.contracts";
import {
	customerBusinessTypeDeleteInput,
	customerBusinessTypeSaveInput,
} from "../src/companies/customer-business-types.contracts";
import { CustomerBusinessTypesService } from "../src/companies/customer-business-types.service";

test("business type names follow the observed 32 character limit and require explicit versioned updates", () => {
	expect(
		customerBusinessTypeSaveInput.parse({ mode: "create", name: "  分销商  " })
			.name,
	).toBe("分销商");
	expect(
		customerBusinessTypeSaveInput.safeParse({
			mode: "create",
			name: "a".repeat(32),
		}).success,
	).toBe(true);
	for (const input of [
		{ mode: "create", name: "a".repeat(33) },
		{ mode: "create", name: " " },
		{ mode: "create", name: "Test", userId: "other" },
		{ mode: "update", name: "Test", id: "id", position: 0 },
		{ mode: "update", name: "Test", id: "id", position: 0, version: 0 },
	])
		expect(customerBusinessTypeSaveInput.safeParse(input).success).toBe(false);
	expect(
		customerBusinessTypeSaveInput.safeParse({
			mode: "update",
			name: "Test",
			id: "id",
			position: 1,
			version: 1,
		}).success,
	).toBe(true);
	expect(
		customerBusinessTypeDeleteInput.safeParse({ id: "id", version: 1 }).success,
	).toBe(true);
	expect(customerBusinessTypeDeleteInput.safeParse({ id: "id" }).success).toBe(
		false,
	);
});

test("company business type association preserves existing classification and explicit clearing", () => {
	const input = companyCreateInput.parse({
		name: "Test",
		businessTypeId: " type ",
		customerType: "LEAD",
	});
	expect(input.businessTypeId).toBe("type");
	expect(input.customerType).toBe("LEAD");
	expect(
		companyUpdateArgs.parse({ id: "company", data: {} }).data.businessTypeId,
	).toBeUndefined();
	expect(
		companyUpdateArgs.parse({ id: "company", data: { businessTypeId: null } })
			.data.businessTypeId,
	).toBeNull();
	for (const businessTypeId of ["", " ", 1, "a".repeat(101)])
		expect(
			companyCreateInput.safeParse({ name: "Test", businessTypeId }).success,
		).toBe(false);
});

function serviceFixture(
	options: {
		revoked?: boolean;
		disabled?: boolean;
		used?: boolean;
		stale?: boolean;
		businessReader?: boolean;
	} = {},
) {
	const writes: unknown[] = [];
	const tx = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({
				disabledAt: options.disabled ? new Date() : null,
			}),
		},
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: { findUnique: async () => ({ roleIds: ["role"] }) },
		accessRole: {
			findMany: async () => [
				{
					grants: options.revoked
						? []
						: options.businessReader
							? [{ resource: "company", action: "read", scope: "own" }]
							: [{ resource: "settings", action: "manage", scope: "all" }],
				},
			],
		},
		company: { count: async () => (options.used ? 1 : 0) },
		customerFollowTaskRule: { count: async () => 0 },
		customerMailReplyTaskRule: { count: async () => 0 },
		customerBusinessType: {
			findMany: async () => [{ id: "type", name: "分销商" }],
			findUnique: async () => ({ version: options.stale ? 2 : 1 }),
			create: async (input: unknown) => {
				writes.push(input);
				return { id: "type" };
			},
			update: async (input: unknown) => {
				writes.push(input);
				return { id: "type" };
			},
			delete: async (input: unknown) => {
				writes.push(input);
				return { id: "type" };
			},
		},
	};
	const db = {
		...tx,
		user: { findUnique: async () => ({ disabledAt: null }) },
		$transaction: async (
			operation: (database: typeof tx) => Promise<unknown>,
		) => operation(tx),
	} as unknown as Db;
	const access = {
		requestContext: async () => null,
	} as unknown as AccessService;
	return { service: new CustomerBusinessTypesService(db, access), writes };
}

test("business options use current customer read permission without granting configuration management", async () => {
	const reader = serviceFixture({ businessReader: true });
	expect(await reader.service.options("actor")).toEqual([
		{ id: "type", name: "分销商" },
	]);
	await expect(
		reader.service.save("actor", {
			mode: "create",
			name: "批发商",
			position: 0,
		}),
	).rejects.toThrow();
	expect(reader.writes).toHaveLength(0);
	await expect(
		serviceFixture({ revoked: true }).service.options("actor"),
	).rejects.toThrow();
	await expect(
		serviceFixture({ businessReader: true, disabled: true }).service.options(
			"actor",
		),
	).rejects.toThrow();
});

test("business type update preserves identity and increments the matching version", async () => {
	const scenario = serviceFixture();
	await scenario.service.save("actor", {
		mode: "update",
		id: "type",
		name: "批发商",
		position: 3,
		version: 1,
	});
	expect(scenario.writes).toEqual([
		{
			where: { id: "type", version: 1 },
			data: { name: "批发商", position: 3, version: { increment: 1 } },
			select: { id: true, name: true, position: true, version: true },
		},
	]);
});

test("fresh revoked or disabled actor and stale configuration prevent writes", async () => {
	for (const options of [
		{ revoked: true },
		{ disabled: true },
		{ stale: true },
	]) {
		const scenario = serviceFixture(options);
		await expect(
			scenario.service.save("actor", {
				mode: "update",
				id: "type",
				name: "批发商",
				position: 3,
				version: 1,
			}),
		).rejects.toThrow();
		expect(scenario.writes).toHaveLength(0);
	}
});

test("in-use type deletion is blocked while unused matching-version deletion succeeds", async () => {
	const used = serviceFixture({ used: true });
	await expect(
		used.service.delete("actor", { id: "type", version: 1 }),
	).rejects.toThrow();
	expect(used.writes).toHaveLength(0);
	const unused = serviceFixture();
	expect(
		await unused.service.delete("actor", { id: "type", version: 1 }),
	).toEqual({ deleted: true });
	expect(unused.writes).toEqual([{ where: { id: "type", version: 1 } }]);
});
