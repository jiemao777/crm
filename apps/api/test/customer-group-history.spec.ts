import { expect, test } from "bun:test";
import type { Db, Prisma } from "@crm/db";
import type { AccessService } from "../src/access/access.service";
import { CustomerGroupsService } from "../src/companies/customer-groups.service";
import {
	appendCustomerHistory,
	customerContactHistoryChanges,
	customerHistoryChange,
} from "../src/companies/customer-history";
import { activeCustomerLifecycleFixture } from "./support/customer-active-lifecycle-fixture";

test("group assignment records before and after display snapshots in its transaction and skips unchanged assignments", async () => {
	let writes = 0;
	let historyWrites = 0;
	let historyFailure = false;
	let snapshotMissing = false;
	let history: unknown;
	const tx = {
		...activeCustomerLifecycleFixture(["company"]),
		member: { findUnique: async () => ({ role: "admin" }) },
		user: {
			findUnique: async () => ({ disabledAt: null, name: "Actor snapshot" }),
		},
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		company: {
			findUnique: async () => ({ id: "company", ownerId: "actor" }),
			findFirst: async () => ({ id: "company" }),
		},
		customerGroupMembership: {
			findMany: async () => [{ groupId: "old" }],
			deleteMany: async () => {
				writes += 1;
				return { count: 1 };
			},
			createMany: async () => {
				writes += 1;
				return { count: 1 };
			},
		},
		customerGroup: {
			count: async () => 1,
			findMany: async (args: unknown) => {
				expect(args).toHaveProperty("select", { id: true, name: true });
				return snapshotMissing
					? []
					: [
							{ id: "old", name: "Old group snapshot" },
							{ id: "new", name: "New group snapshot" },
						];
			},
		},
		customerHistoryEvent: {
			create: async (args: unknown) => {
				historyWrites += 1;
				history = args;
				if (historyFailure) throw new Error("history unavailable");
				return { id: "event" };
			},
		},
	};
	const db = {
		...tx,
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const access = {
		requestContext: async () => null,
	} as unknown as AccessService;
	const service = new CustomerGroupsService(db, access);
	expect(
		await service.assign("actor", {
			companyId: "company",
			expectedGroupIds: ["old"],
			groupIds: ["new"],
		}),
	).toEqual({ companyId: "company", groupIds: ["new"] });
	expect(history).toEqual({
		data: {
			companyId: "company",
			actorId: "actor",
			actorName: "Actor snapshot",
			kind: "COMPANY_EDIT",
			contactId: null,
			changes: [
				{
					field: "groups",
					before: ["Old group snapshot"],
					after: ["New group snapshot"],
				},
			],
		},
		select: { id: true },
	});
	expect(writes).toBe(2);
	expect(historyWrites).toBe(1);
	await service.assign("actor", {
		companyId: "company",
		expectedGroupIds: ["old"],
		groupIds: ["old"],
	});
	expect(writes).toBe(2);
	expect(historyWrites).toBe(1);
	snapshotMissing = true;
	await expect(
		service.assign("actor", {
			companyId: "company",
			expectedGroupIds: ["old"],
			groupIds: ["new"],
		}),
	).rejects.toThrow("分组已变化");
	expect(writes).toBe(2);
	snapshotMissing = false;
	historyFailure = true;
	await expect(
		service.assign("actor", {
			companyId: "company",
			expectedGroupIds: ["old"],
			groupIds: ["new"],
		}),
	).rejects.toThrow("history unavailable");
	expect(historyWrites).toBe(2);
});

test("customer history rejects duplicate and unsupported fields before looking up the actor", async () => {
	let reads = 0;
	const tx = {
		user: {
			findUnique: async () => {
				reads += 1;
				return null;
			},
		},
	} as unknown as Prisma.TransactionClient;
	await expect(
		appendCustomerHistory(tx, {
			companyId: "company",
			actorId: "actor",
			kind: "COMPANY_EDIT",
			changes: [
				{ field: "groups", before: [], after: [] },
				{ field: "groups", before: [], after: [] },
			],
		}),
	).rejects.toThrow();
	expect(reads).toBe(0);
	expect(
		customerHistoryChange.safeParse({
			field: "password",
			before: null,
			after: "hidden",
		}).success,
	).toBe(false);
	await expect(
		appendCustomerHistory(tx, {
			companyId: "company",
			actorId: "actor",
			kind: "COMPANY_EDIT",
			changes: [
				{ field: "firstName", before: null, after: "Private contact" },
			] as never,
		}),
	).rejects.toThrow();
	expect(reads).toBe(0);
});

test("contact creation history rejects non-creation snapshots before actor lookup", async () => {
	let reads = 0;
	const tx = {
		user: {
			findUnique: async () => {
				reads += 1;
				return null;
			},
		},
	} as unknown as Prisma.TransactionClient;
	for (const changes of [
		[
			{
				field: "email" as const,
				before: "old@example.test",
				after: "new@example.test",
			},
		],
		[{ field: "firstName" as const, before: null, after: ["Array"] }],
		[{ field: "stage" as const, before: null, after: "Customer" }],
	]) {
		await expect(
			appendCustomerHistory(tx, {
				companyId: "company",
				actorId: "actor",
				contactId: "contact",
				kind: "CONTACT_CREATE",
				changes,
			}),
		).rejects.toThrow();
	}
	expect(reads).toBe(0);
	expect(
		customerContactHistoryChanges.safeParse([
			{ field: "email", before: null, after: "snapshot@example.test" },
		]).success,
	).toBe(true);
	expect(
		customerContactHistoryChanges.safeParse([
			{ field: "email", before: null, after: null },
			{ field: "email", before: null, after: "second@example.test" },
		]).success,
	).toBe(false);
});
