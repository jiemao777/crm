import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("unified timeline limits both streams and excludes contact snapshots when contact visibility is absent", async () => {
	let contactsVisible = false;
	let publicCustomer = true;
	let contactReads = 0;
	let eventReads = 0;
	let corrupt = false;
	const date = new Date("2026-10-09T00:00:00Z");
	const tx = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({ disabledAt: null }),
			findMany: async () => [{ id: "actor", name: "Current actor" }],
		},
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: {
			findUnique: async () => ({ roleIds: ["role"], teamIds: [] }),
		},
		accessRole: {
			findMany: async () => [
				{
					id: "role",
					name: "Role",
					grants: [
						{ resource: "customer_pool", action: "read", scope: "all" },
						...(contactsVisible
							? [{ resource: "contact", action: "read", scope: "all" }]
							: []),
					],
				},
			],
		},
		company: {
			findFirst: async () => (publicCustomer ? { id: "company" } : null),
		},
		customerPoolSettings: {
			findUnique: async () => ({ showContactsInPool: true }),
		},
		contact: {
			findMany: async () => {
				contactReads += 1;
				return [{ id: "contact" }];
			},
		},
		customerHistoryEvent: {
			findMany: async (args: { where: { AND: unknown[] } }) => {
				eventReads += 1;
				expect(args).toHaveProperty("take", 3);
				expect(args).not.toHaveProperty("skip");
				expect(args.where.AND[0]).toHaveProperty("company.is", {
					id: "company",
					poolState: "PUBLIC",
				});
				expect(args.where.AND[2]).toEqual({
					OR: [
						{ kind: "COMPANY_EDIT", contactId: null },
						...(contactsVisible
							? [{ kind: "CONTACT_CREATE", contactId: { in: ["contact"] } }]
							: []),
					],
				});
				return [
					{
						id: "a",
						kind: "COMPANY_EDIT",
						actorName: "Snapshot actor",
						changes: [
							{
								field: corrupt ? "firstName" : "name",
								before: null,
								after: "Snapshot value",
							},
						],
						createdAt: date,
					},
				];
			},
		},
		customerPoolEvent: {
			findMany: async (args: unknown) => {
				eventReads += 1;
				expect(args).toHaveProperty("take", 3);
				return [
					{
						id: "z",
						kind: "RELEASE",
						createdAt: date,
						reasonName: "Reason",
						actorId: "actor",
						previousOwnerId: null,
						nextOwnerId: null,
					},
				];
			},
		},
	};
	const router = new CustomerPoolRouter({
		$transaction: async (operation: (client: typeof tx) => Promise<unknown>) =>
			operation(tx),
	} as unknown as Db);
	const invoke = () =>
		router.timeline({ user: { id: "actor" } } as AuthedTrpcContext, {
			companyId: "company",
			pageSize: 2,
		});
	const first = await invoke();
	expect(first.rows.map((row) => `${row.source}:${row.id}`)).toEqual([
		"POOL:z",
		"CUSTOMER:a",
	]);
	expect(first.rows[0]).not.toHaveProperty("actorId");
	expect(first.rows[1]).toHaveProperty("actorName", "Snapshot actor");
	expect(first.nextCursor).toBeNull();
	expect(contactReads).toBe(0);
	contactsVisible = true;
	await invoke();
	expect(contactReads).toBe(1);
	corrupt = true;
	await expect(invoke()).rejects.toThrow("暂时无法读取客户操作历史");
	const before = eventReads;
	publicCustomer = false;
	await expect(invoke()).rejects.toThrow("移出公海");
	expect(eventReads).toBe(before);
});
