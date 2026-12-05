import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { currentAccess, withAccess } from "../src/access/access-context";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("contact history requires current contact visibility and limits snapshots to contacts still in the public customer", async () => {
	let poolRead = true;
	let contactRead = true;
	let showContacts: boolean | null = true;
	let publicCustomer = true;
	let contactPresent = true;
	let reads = 0;
	let settingsReads = 0;
	let eventWhere: unknown;
	let changes: unknown = [
		{ field: "email", before: null, after: "historical@example.test" },
	];
	const date = new Date("2026-10-09T00:00:00Z");
	const contactWhere = {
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
			findFirst: async () => (publicCustomer ? { id: "company" } : null),
		},
		customerPoolSettings: {
			findUnique: async () => {
				settingsReads += 1;
				return showContacts === null
					? null
					: { showContactsInPool: showContacts };
			},
		},
		contact: {
			findMany: async (args: unknown) => {
				reads += 1;
				expect(args).toEqual({ where: contactWhere, select: { id: true } });
				expect(currentAccess()?.scopes.Contact).toEqual(contactWhere);
				return contactPresent ? [{ id: "current-contact" }] : [];
			},
		},
		customerHistoryEvent: {
			findMany: async (args: { where: unknown; select: unknown }) => {
				reads += 1;
				eventWhere = args.where;
				expect(args).toHaveProperty("where.contactId.in", ["current-contact"]);
				expect(args).toHaveProperty("where.kind", "CONTACT_CREATE");
				expect(args).toHaveProperty("where.company.is", {
					id: "company",
					poolState: "PUBLIC",
				});
				expect(args).toHaveProperty("skip", 20);
				expect(args).toHaveProperty("take", 20);
				expect(args).toHaveProperty("orderBy", [
					{ createdAt: "desc" },
					{ id: "desc" },
				]);
				expect(args.select).toEqual({
					id: true,
					actorName: true,
					changes: true,
					createdAt: true,
				});
				return [
					{
						id: "event",
						actorName: "Historical actor",
						changes,
						createdAt: date,
					},
				];
			},
			count: async (args: unknown) => {
				reads += 1;
				expect(args).toEqual({ where: eventWhere });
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
	const invoke = () =>
		withAccess(
			{ userId: "actor", grants: [], scopes: { Contact: { id: { in: [] } } } },
			() =>
				router.contactHistory({ user: { id: "actor" } } as AuthedTrpcContext, {
					companyId: "company",
					page: 2,
					pageSize: 20,
				}),
		);
	expect((await invoke()).rows).toEqual([
		{
			id: "event",
			actorName: "Historical actor",
			changes: [
				{ field: "email", before: null, after: "historical@example.test" },
			],
			createdAt: date.toISOString(),
		},
	]);
	changes = [{ field: "stage", before: null, after: "Private stage" }];
	await expect(invoke()).rejects.toThrow("暂时无法读取联系人创建历史");
	const readsBefore = reads;
	showContacts = false;
	expect((await invoke()).visible).toBe(false);
	showContacts = null;
	expect((await invoke()).visible).toBe(false);
	contactRead = false;
	const settingsBefore = settingsReads;
	expect((await invoke()).visible).toBe(false);
	expect(settingsReads).toBe(settingsBefore);
	expect(reads).toBe(readsBefore);
	poolRead = false;
	await expect(invoke()).rejects.toThrow("没有读取全部公海客户的权限");
	poolRead = true;
	publicCustomer = false;
	await expect(invoke()).rejects.toThrow("已移出公海");
	expect(reads).toBe(readsBefore);
	publicCustomer = true;
	contactRead = true;
	showContacts = true;
	contactPresent = false;
	expect(await invoke()).toEqual({
		visible: true,
		rows: [],
		total: 0,
		page: 2,
		pageSize: 20,
	});
	expect(reads).toBe(readsBefore + 1);
});
