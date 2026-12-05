import { expect, it } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessService } from "../src/access/access.service";
import { CustomerFollowsService } from "../src/companies/customer-follows.service";

function fixture(
	options: {
		disabledInTransaction?: boolean;
		readable?: boolean;
		revokedInTransaction?: boolean;
	} = {},
) {
	const rows = new Set(["company:other"]);
	let transactions = 0;
	const member = { findUnique: async () => ({ role: "member" }) };
	const transactionDatabase = {
		$queryRaw: async () => [{ available: false }],
		member,
		accessPolicy: {
			findUnique: async () => ({
				enabled: options.revokedInTransaction ?? false,
			}),
		},
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		user: {
			findUnique: async () => ({
				disabledAt: options.disabledInTransaction ? new Date() : null,
			}),
		},
		company: {
			findMany: async (input: {
				where: { AND: { id?: { in: string[] } }[] };
			}) =>
				options.readable === false
					? []
					: (input.where.AND[0]?.id?.in ?? []).map((id) => ({ id })),
			findUnique: async () =>
				options.readable === false ? null : { id: "company" },
		},
		customerFollow: {
			createMany: async (input: {
				data: { companyId: string; userId: string }[];
			}) => {
				for (const row of input.data)
					rows.add(`${row.companyId}:${row.userId}`);
				return { count: input.data.length };
			},
			deleteMany: async (input: {
				where: { companyId: string | { in: string[] }; userId: string };
			}) => {
				const ids =
					typeof input.where.companyId === "string"
						? [input.where.companyId]
						: input.where.companyId.in;
				return {
					count: ids.reduce(
						(count, id) =>
							count + Number(rows.delete(`${id}:${input.where.userId}`)),
						0,
					),
				};
			},
		},
	};
	const database = {
		member,
		user: { findUnique: async () => ({ disabledAt: null }) },
		$transaction: async <T>(
			operation: (tx: typeof transactionDatabase) => Promise<T>,
		) => {
			transactions += 1;
			return operation(transactionDatabase);
		},
	} as unknown as Db;
	const access = {
		requestContext: async () => null,
	} as unknown as AccessService;
	return {
		service: new CustomerFollowsService(database, access),
		rows,
		transactions: () => transactions,
	};
}

it("rejects suspension detected after initial authorization before changing personal follows", async () => {
	const test = fixture({ disabledInTransaction: true });
	await expect(
		test.service.set("actor", { id: "company", followed: true }),
	).rejects.toThrow("停用");
	expect(test.transactions()).toBe(1);
	expect([...test.rows]).toEqual(["company:other"]);
});

it("rejects read permission revoked inside the transaction for both follow entry points", async () => {
	const test = fixture({ revokedInTransaction: true });
	await expect(
		test.service.set("actor", { id: "company", followed: true }),
	).rejects.toThrow("权限");
	await expect(
		test.service.setMany("actor", {
			ids: ["company", "second"],
			followed: true,
		}),
	).rejects.toThrow("权限");
	expect([...test.rows]).toEqual(["company:other"]);
});

it("validates the entire bulk selection before changing personal follows", async () => {
	const test = fixture({ readable: false });
	await expect(
		test.service.setMany("actor", {
			ids: ["company", "other"],
			followed: true,
		}),
	).rejects.toThrow("读取权限");
	expect([...test.rows]).toEqual(["company:other"]);
});

it("bulk follow and unfollow remain personal and idempotent", async () => {
	const test = fixture();
	await test.service.setMany("actor", {
		ids: ["company", "second"],
		followed: true,
	});
	await test.service.setMany("actor", {
		ids: ["company", "second"],
		followed: true,
	});
	expect([...test.rows].sort()).toEqual([
		"company:actor",
		"company:other",
		"second:actor",
	]);
	await test.service.setMany("actor", {
		ids: ["company", "second"],
		followed: false,
	});
	expect([...test.rows]).toEqual(["company:other"]);
	await expect(
		test.service.setMany("actor", {
			ids: ["company", "company"],
			followed: true,
		}),
	).rejects.toThrow("重复");
	expect([...test.rows]).toEqual(["company:other"]);
});

it("rejects an unreadable or deleted customer without changing any follow", async () => {
	const test = fixture({ readable: false });
	await expect(
		test.service.set("actor", { id: "company", followed: false }),
	).rejects.toThrow("读取权限");
	expect([...test.rows]).toEqual(["company:other"]);
});

it("keeps repeated follow and unfollow operations personal and idempotent", async () => {
	const test = fixture();
	await test.service.set("actor", { id: "company", followed: true });
	await test.service.set("actor", { id: "company", followed: true });
	expect([...test.rows].sort()).toEqual(["company:actor", "company:other"]);
	await test.service.set("actor", { id: "company", followed: false });
	await test.service.set("actor", { id: "company", followed: false });
	expect([...test.rows]).toEqual(["company:other"]);
});

it("rejects invalid bulk input before opening a transaction", async () => {
	const test = fixture();
	for (const input of [
		{ ids: [], followed: true },
		{ ids: [" "], followed: true },
		{ ids: ["company", " company "], followed: true },
		{
			ids: Array.from({ length: 201 }, (_, index) => `customer-${index}`),
			followed: true,
		},
		{ ids: ["x".repeat(101)], followed: true },
		{ ids: ["company"], followed: "true" },
		{ ids: ["company"], followed: true, userId: "other" },
	]) {
		await expect(
			test.service.setMany("actor", input as never),
		).rejects.toThrow();
	}
	expect(test.transactions()).toBe(0);
	expect([...test.rows]).toEqual(["company:other"]);
});
