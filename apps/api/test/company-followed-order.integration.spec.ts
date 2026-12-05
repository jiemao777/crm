import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { companyListInput } from "../src/companies/companies.contracts";
import { CompaniesService } from "../src/companies/companies.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned followed-order database required");

test("followed customers list recently active follows first, then newest follows", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Followed",
			slug: "followed",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: false } });
	for (const id of ["follow-owner", "follow-other"]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "owner",
				createdAt: new Date(),
			},
		});
	}
	const day = (n: number) => new Date(Date.UTC(2026, 9, n, 8));
	const companies: [string, Date | null, Date | null, Date][] = [
		["quiet-old", null, day(1), day(1)],
		["quiet-new", day(2), day(8), day(1)],
		["active-early", day(9), day(3), day(1)],
		["active-late", day(12), day(4), day(1)],
		["stale-activity", day(5), day(6), day(1)],
		["not-followed", day(13), null, day(13)],
	];
	for (const [name, activity, followed, created] of companies) {
		await db.company.create({
			data: {
				id: name,
				name,
				poolState: "PRIVATE",
				ownerId: "follow-owner",
				lastActivityAt: activity,
				createdAt: created,
			},
		});
		if (followed)
			await db.customerFollow.create({
				data: { companyId: name, userId: "follow-owner", createdAt: followed },
			});
	}
	await db.customerFollow.create({
		data: {
			companyId: "not-followed",
			userId: "follow-other",
			createdAt: day(13),
		},
	});
	const service = new CompaniesService(
		db,
		{} as never,
		{ queuedCompanies: async () => new Set<string>() } as never,
		{} as never,
		{} as never,
		{} as never,
	);
	const page = async (input: Record<string, unknown>) => {
		const result = await service.list(
			companyListInput.parse({ scope: "followed", ...input }),
			"follow-owner",
		);
		return { ids: result.rows.map((row) => row.id), total: result.total };
	};
	const first = await page({ page: 1, pageSize: 2 });
	const second = await page({ page: 2, pageSize: 2 });
	const third = await page({ page: 3, pageSize: 2 });
	expect(first).toEqual({ ids: ["active-late", "active-early"], total: 5 });
	expect(second).toEqual({ ids: ["quiet-new", "stale-activity"], total: 5 });
	expect(third).toEqual({ ids: ["quiet-old"], total: 5 });
	expect((await page({ pageSize: 50 })).ids).toEqual([
		"active-late",
		"active-early",
		"quiet-new",
		"stale-activity",
		"quiet-old",
	]);
	expect((await page({ pageSize: 50, sort: "name", dir: "asc" })).ids).toEqual([
		"active-early",
		"active-late",
		"quiet-new",
		"quiet-old",
		"stale-activity",
	]);
	expect((await page({ pageSize: 50, q: "quiet" })).ids).toEqual([
		"quiet-new",
		"quiet-old",
	]);
	const mine = await service.list(
		companyListInput.parse({ scope: "mine", pageSize: 50 }),
		"follow-owner",
	);
	expect(mine.rows.map((row) => row.id)[0]).toBe("not-followed");
});
