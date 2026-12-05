import "reflect-metadata";
import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerFieldAccessService } from "../src/access/customer-field-access.service";

test("an unmigrated database preserves legacy field access without reading the missing table", async () => {
	const db = {
		user: { findUnique: async () => ({ disabledAt: null }) },
		member: { findUnique: async () => ({ role: "member" }) },
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		$queryRaw: async () => [{ available: false }],
	} as unknown as Db;
	expect(
		await new CustomerFieldAccessService(db).effective("actor"),
	).toBeUndefined();
});
test("the admin field editor reports migration absence without accessing the missing model", async () => {
	const db = {
		user: { findUnique: async () => ({ disabledAt: null }) },
		member: { findUnique: async () => ({ role: "owner" }) },
		accessRole: { findUnique: async () => ({ id: "role", version: 3 }) },
		customerFieldDefinition: { findMany: async () => [] },
		$queryRaw: async () => [{ available: false }],
	} as unknown as Db;
	const service = new CustomerFieldAccessService(db);
	const result = await service.read("owner", "role");
	expect(result.available).toBe(false);
	expect(result.rules).toBeNull();
	expect(result.roleVersion).toBe(3);
	await expect(
		service.save("owner", {
			roleId: "role",
			roleVersion: 3,
			version: 0,
			rules: { company: {}, customer_pool: {} },
		}),
	).rejects.toThrow("迁移尚未应用");
});
