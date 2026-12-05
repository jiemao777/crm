import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { currentAccess, withAccess } from "../src/access/access-context";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("pool contacts require current pool and contact grants plus explicit display configuration", async () => {
	let poolRead = true;
	let contactRead = true;
	let showContacts: boolean | null = true;
	let publicCustomer = true;
	let contactReads = 0;
	let settingReads = 0;
	const where = {
		companyId: "company",
		company: { is: { id: "company", poolState: "PUBLIC" } },
	};
	const tx = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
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
						...(poolRead
							? [{ resource: "customer_pool", action: "read", scope: "all" }]
							: []),
						...(contactRead
							? [{ resource: "contact", action: "read", scope: "all" }]
							: []),
					],
				},
			],
		},
		company: {
			findFirst: async (args: unknown) => {
				expect(args).toEqual({
					where: { id: "company", poolState: "PUBLIC" },
					select: { id: true, primaryContactId: true },
				});
				return publicCustomer
					? { id: "company", primaryContactId: "contact" }
					: null;
			},
		},
		customerPoolSettings: {
			findUnique: async () => {
				settingReads += 1;
				return showContacts === null
					? null
					: { showContactsInPool: showContacts };
			},
		},
		contact: {
			findMany: async (args: unknown) => {
				contactReads += 1;
				expect(args).toEqual({
					where,
					orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
					skip: 20,
					take: 20,
					select: {
						id: true,
						firstName: true,
						lastName: true,
						nickname: true,
						email: true,
						phone: true,
						title: true,
					},
				});
				expect(currentAccess()?.scopes.Contact).toEqual(where);
				return [
					{
						id: "contact",
						firstName: "Primary",
						lastName: null,
						nickname: "Public alias",
						email: "test@example.test",
						phone: null,
						title: "Buyer",
					},
				];
			},
			count: async (args: unknown) => {
				contactReads += 1;
				expect(args).toEqual({ where });
				return 21;
			},
		},
	};
	const db = {
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const router = new CustomerPoolRouter(db);
	const ctx = { user: { id: "actor" } } as AuthedTrpcContext;
	const input = { companyId: "company", page: 2, pageSize: 20 };
	const invoke = () =>
		withAccess(
			{
				userId: "actor",
				grants: [],
				scopes: {
					Contact: { id: { in: [] } },
					Company: { poolState: "PUBLIC" },
				},
			},
			() => router.contacts(ctx, input),
		);
	const result = await invoke();
	expect(result.visible).toBe(true);
	expect(result.total).toBe(21);
	expect(result.rows[0]).toHaveProperty("primary", true);
	expect(result.rows[0]).toHaveProperty("nickname", "Public alias");
	expect(result.rows[0]).not.toHaveProperty("ownerId");
	expect(contactReads).toBe(2);
	showContacts = false;
	expect(await invoke()).toEqual({
		visible: false,
		rows: [],
		total: 0,
		page: 2,
		pageSize: 20,
	});
	showContacts = null;
	expect((await invoke()).visible).toBe(false);
	contactRead = false;
	const settingsBefore = settingReads;
	expect((await invoke()).visible).toBe(false);
	expect(settingReads).toBe(settingsBefore);
	expect(contactReads).toBe(2);
	poolRead = false;
	await expect(invoke()).rejects.toThrow("没有读取全部公海客户的权限");
	poolRead = true;
	publicCustomer = false;
	await expect(invoke()).rejects.toThrow("已移出公海");
	expect(contactReads).toBe(2);
});
