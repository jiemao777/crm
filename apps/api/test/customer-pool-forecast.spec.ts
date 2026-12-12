import { expect, test } from "bun:test";
import type { Db, Prisma } from "@crm/db";
import { customerPoolForecast } from "../src/companies/customer-pool-forecast";

const now = new Date("2026-11-03T03:00:00Z");
const day = (offset: number) => new Date(+now + offset * 86_400_000);
const visible = { ownerId: "viewer" };

function fixture({ count = 201, transferFirstAfterPage = false } = {}) {
	const reads = { rule: 0, member: 0, whitelist: 0, settings: 0, pages: 0 };
	const rule = {
		id: "r",
		version: 1,
		configuredById: "admin",
		target: { kind: "STAGE", stageId: null },
		enabled: true,
		startsAt: day(-1),
		condition: "NO_CONTACT",
		days: 2,
	};
	const pages: Prisma.CompanyWhereInput[][] = [];
	const checks: number[] = [];
	const ids = Array.from({ length: count }, (_, i) =>
		String(i).padStart(String(count).length, "0"),
	);
	const db = {
		member: {
			findUnique: async () => {
				reads.member++;
				return { role: "admin" };
			},
		},
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerPoolSettings: { findUnique: async () => null },
		customerPoolRule: {
			findMany: async () => [{ id: rule.id }],
			findUnique: async () => {
				reads.rule++;
				return rule;
			},
		},
		customerPoolWhitelist: {
			findMany: async () => {
				reads.whitelist++;
				return [{ userId: "protected" }];
			},
		},
		customerFollowRuleSettings: {
			findUnique: async () => {
				reads.settings++;
				return null;
			},
		},
		company: {
			findMany: async ({
				where,
				take,
			}: {
				where: { AND: Prisma.CompanyWhereInput[] };
				take?: number;
			}) => {
				const firstOwner =
					transferFirstAfterPage && reads.pages > 0 ? "other" : "viewer";
				const readable = (id: string) =>
					id !== ids[0] || firstOwner === visible.ownerId;
				if (!take) {
					expect(where.AND).toContainEqual(visible);
					const filter = where.AND.find((part) => part.id);
					expect(filter).toMatchObject({
						poolState: "PRIVATE",
						recycleEntry: null,
					});
					const batch =
						typeof filter?.id === "object" ? filter.id.in : undefined;
					if (!Array.isArray(batch)) throw new Error("Missing forecast IDs");
					checks.push(batch.length);
					return batch.filter(readable).map((id) => ({ id }));
				}
				pages.push(where.AND);
				reads.pages++;
				const cutoff = where.AND.find((part) => part.createdAt)?.createdAt;
				const cursor = where.AND.find((part) => part.id)?.id;
				const after = typeof cursor === "object" ? cursor.gt : "";
				const end = (cutoff as { lte: Date }).lte < day(-1) ? 1 : ids.length;
				return ids
					.slice(0, end)
					.filter(readable)
					.filter((id) => id > (after ?? ""))
					.slice(0, take)
					.map((id) => ({ id }));
			},
		},
	} as unknown as Db;
	return { db, reads, rule, pages, checks };
}

test("forecast rechecks visibility in batches when a customer changes owners after the first page", async () => {
	const { db, checks } = fixture({ count: 1001, transferFirstAfterPage: true });
	const result = await customerPoolForecast(db, visible, now);
	expect(result.rows.some((row) => row.companyId === "0000")).toBe(false);
	expect(result.rows).toHaveLength(1000);
	expect(checks).toEqual([1000, 1]);
});

test("forecast shares rule reads across days and pages, with the earliest visible due date", async () => {
	const { db, reads, pages, rule } = fixture();
	const result = await customerPoolForecast(db, visible, now);
	expect(result.rows).toHaveLength(201);
	expect(result.rows[0]).toEqual({
		companyId: "000",
		dueAt: now.toISOString(),
		ruleId: "r",
	});
	expect(result.rows.at(-1)).toEqual({
		companyId: "200",
		dueAt: day(1).toISOString(),
		ruleId: "r",
	});
	expect(reads).toEqual({
		rule: 1,
		member: 1,
		whitelist: 1,
		settings: 1,
		pages: 5,
	});
	for (const page of pages) {
		expect(page).toContainEqual(visible);
		expect(page).toContainEqual({ recycleEntry: null });
		expect(page).toContainEqual({
			OR: [{ ownerId: null }, { ownerId: { notIn: ["protected"] } }],
		});
	}
	rule.enabled = false;
	expect((await customerPoolForecast(db, visible, now)).rows).toEqual([]);
	expect(reads.rule).toBe(2);
	expect(reads.pages).toBe(5);
});

test("a future rule that starts after its cutoff saturates still runs on its first eligible day", async () => {
	const { db, reads, rule } = fixture();
	rule.startsAt = new Date(+day(4) + 1);
	const result = await customerPoolForecast(db, visible, now);
	expect(result.rows).toHaveLength(201);
	expect(result.rows[0]?.dueAt).toBe(day(5).toISOString());
	expect(reads.pages).toBe(2);
});
