import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CUSTOMER_STAGE_COLORS } from "@crm/db/customer-fields";
import type { AccessService } from "../src/access/access.service";
import {
	companyCreateInput,
	companyUpdateArgs,
} from "../src/companies/companies.contracts";
import { customerStageSaveInput } from "../src/companies/customer-stages.contracts";
import { CustomerStagesService } from "../src/companies/customer-stages.service";

test("customer stage association supports explicit clearing while keeping classification and business type independent", () => {
	const created = companyCreateInput.parse({
		name: "Test",
		customerStageId: " stage-id ",
		businessTypeId: "business-id",
		customerType: "LEAD",
	});
	expect(created.customerStageId).toBe("stage-id");
	expect(created.businessTypeId).toBe("business-id");
	expect(created.customerType).toBe("LEAD");
	expect(
		companyUpdateArgs.parse({ id: "a", data: {} }).data.customerStageId,
	).toBeUndefined();
	expect(
		companyUpdateArgs.parse({ id: "a", data: { customerStageId: null } }).data
			.customerStageId,
	).toBeNull();
	for (const customerStageId of ["", " ", "a".repeat(101), 1, {}])
		expect(
			companyUpdateArgs.safeParse({ id: "a", data: { customerStageId } })
				.success,
		).toBe(false);
});

test("customer stages require an observed palette color and a 32 character name", () => {
	for (const color of CUSTOMER_STAGE_COLORS)
		expect(
			customerStageSaveInput.safeParse({
				mode: "create",
				name: "阶段",
				color,
			}).success,
		).toBe(true);
	const base = { mode: "create", name: "阶段", color: "#000000" };
	for (const input of [
		{ ...base, position: 0 },
		{ ...base, color: "red" },
		{ ...base, color: "#ffffff" },
		{ ...base, color: undefined },
		{ ...base, name: "a".repeat(33) },
		{ ...base, name: " " },
		{ ...base, userId: "other" },
		{ ...base, mode: "update", id: "id" },
	])
		expect(customerStageSaveInput.safeParse(input).success).toBe(false);
});

test("stage creation appends automatically without exposing position as an editable field", async () => {
	for (const lastPosition of [null, 7]) {
		let data: unknown;
		const tx = {
			member: { findUnique: async () => ({ role: "owner" }) },
			user: { findUnique: async () => ({ disabledAt: null }) },
			customerStage: {
				findFirst: async () =>
					lastPosition === null ? null : { position: lastPosition },
				create: async (input: { data: unknown }) => {
					data = input.data;
					return { id: "stage" };
				},
			},
		};
		const db = {
			...tx,
			$transaction: async (
				operation: (database: typeof tx) => Promise<unknown>,
			) => operation(tx),
		} as unknown as Db;
		const service = new CustomerStagesService(db, {
			requestContext: async () => null,
		} as unknown as AccessService);
		await service.save("actor", {
			mode: "create",
			name: "阶段",
			color: "#000000",
		});
		expect(data).toEqual({
			name: "阶段",
			color: "#000000",
			position: lastPosition === null ? 0 : 8,
		});
	}
});

test("customer stage writes keep color and stable identity, while revoked, stale or in-use changes are rejected", async () => {
	async function run(
		options: { revoked?: boolean; stale?: boolean; used?: boolean } = {},
		deleting = false,
	) {
		const writes: unknown[] = [];
		const tx = {
			member: { findUnique: async () => ({ role: "member" }) },
			user: { findUnique: async () => ({ disabledAt: null }) },
			accessPolicy: { findUnique: async () => ({ enabled: true }) },
			accessMember: { findUnique: async () => ({ roleIds: ["role"] }) },
			accessRole: {
				findMany: async () => [
					{
						grants: options.revoked
							? []
							: [{ resource: "settings", action: "manage", scope: "all" }],
					},
				],
			},
			company: { count: async () => (options.used ? 1 : 0) },
			customerStage: {
				findUnique: async () => ({ version: options.stale ? 2 : 1 }),
				update: async (input: unknown) => {
					writes.push(input);
					return { id: "stage" };
				},
				delete: async (input: unknown) => {
					writes.push(input);
					return { id: "stage" };
				},
			},
		};
		const db = {
			...tx,
			$transaction: async (
				operation: (database: typeof tx) => Promise<unknown>,
			) => operation(tx),
		} as unknown as Db;
		const service = new CustomerStagesService(db, {
			requestContext: async () => null,
		} as unknown as AccessService);
		const operation = deleting
			? service.delete("actor", { id: "stage", version: 1 })
			: service.save("actor", {
					mode: "update",
					id: "stage",
					version: 1,
					name: "关注",
					color: "#209890",
				});
		if (options.revoked || options.stale || options.used)
			await expect(operation).rejects.toThrow();
		else await operation;
		return writes;
	}
	const writes = await run();
	expect(writes).toEqual([
		{
			where: { id: "stage", version: 1 },
			data: {
				name: "关注",
				color: "#209890",

				version: { increment: 1 },
			},
			select: {
				id: true,
				name: true,
				color: true,
				position: true,
				version: true,
			},
		},
	]);
	expect(await run({ revoked: true })).toHaveLength(0);
	expect(await run({ stale: true })).toHaveLength(0);
	expect(await run({ used: true }, true)).toHaveLength(0);
});
