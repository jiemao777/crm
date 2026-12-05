import { expect, spyOn, test } from "bun:test";
import type { Db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import { CustomerRecycleService } from "../src/companies/customer-recycle.service";

test("recycle list applies the same customer scope to totals and paginated rows", async () => {
	const requests: Array<Record<string, unknown>> = [];
	const qualificationRows = [
		[{ version: 1 }],
		[{ disabledAt: null }],
		[{ role: "member" }],
	];
	let query = 0;
	const transaction = {
		company: {
			findFirst: async () => ({
				id: "fixture-company",
				name: "Fixture",
				recycleState: { version: 5 },
				recycleEntry: null,
			}),
		},
		$queryRaw: async () => qualificationRows[query++],
		accessMember: {
			findUnique: async () => ({ roleIds: ["fixture"], version: 1 }),
		},
		accessRole: {
			findMany: async () => [
				{
					grants: [
						{
							resource: "settings",
							action: "manage_recycle_bin",
							scope: "all",
						},
					],
				},
			],
		},
		customerRecycleEntry: {
			count: async (args: Record<string, unknown>) => {
				requests.push(args);
				return 3;
			},
			findMany: async (args: Record<string, unknown>) => {
				requests.push(args);
				return [];
			},
		},
	};
	const database = {
		$transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
			operation(transaction),
	} as unknown as Db;
	const assert = spyOn(AccessService.prototype, "assert").mockImplementation(
		async () => ({}) as never,
	);
	const scope = spyOn(AccessService.prototype, "scope").mockResolvedValue({
		ownerId: "fixture-actor",
	});
	try {
		expect(
			await new CustomerRecycleService(database).list("fixture-actor", {
				page: 2,
				pageSize: 2,
				search: " Example ",
			}),
		).toEqual({ items: [], total: 3, page: 2, pageSize: 2 });
		expect(assert).toHaveBeenCalledWith("fixture-actor", "company", "read");
		expect(scope).toHaveBeenCalledWith("fixture-actor", "company", "read");
		expect(requests[0]?.where).toEqual({
			company: {
				is: {
					AND: [{ ownerId: "fixture-actor" }],
					name: { contains: "Example", mode: "insensitive" },
				},
			},
		});
		expect(requests[1]?.where).toEqual(requests[0]?.where);
		expect(requests[1]).toMatchObject({ skip: 2, take: 2 });
		query = 0;
		expect(
			await new CustomerRecycleService(database).prepare("fixture-actor", {
				companyId: "fixture-company",
			}),
		).toEqual({
			companyId: "fixture-company",
			name: "Fixture",
			expectedVersion: 5,
			recycled: false,
		});
	} finally {
		assert.mockRestore();
		scope.mockRestore();
	}
});
