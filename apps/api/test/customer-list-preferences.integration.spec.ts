import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { CustomerListPreferencesService } from "../src/companies/customer-list-preferences.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned list preference database required");

test("customer list columns and sort persist per user and per view", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "List preferences",
			slug: "list-preferences",
			createdAt: new Date(),
		},
	});
	for (const id of ["list-owner", "list-other"]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
	}
	const segment = await db.customerSegment.create({
		data: {
			userId: "list-owner",
			name: "重点客群",
			normalizedName: "重点客群",
			filters: {},
		},
	});
	const otherSegment = await db.customerSegment.create({
		data: {
			userId: "list-other",
			name: "别人的客群",
			normalizedName: "别人的客群",
			filters: {},
		},
	});
	const service = new CustomerListPreferencesService(db);
	expect(
		await service.preference("list-owner", { view: "scope:mine" }),
	).toEqual({
		view: "scope:mine",
		hiddenColumns: null,
		columnOrder: [],
		sort: null,
		dir: null,
		version: null,
	});
	const mine = await service.save("list-owner", {
		view: "scope:mine",
		hiddenColumns: ["tags", "tags", "industry"],
		sort: "name",
		dir: "desc",
		version: null,
	});
	expect(mine).toEqual({
		view: "scope:mine",
		hiddenColumns: ["tags", "industry"],
		columnOrder: [],
		sort: "name",
		dir: "desc",
		version: 1,
	});
	const segmentView = `segment:${segment.id}`;
	await service.save("list-owner", {
		view: segmentView,
		hiddenColumns: [],
		sort: "lastActivityAt",
		dir: "asc",
		version: null,
	});
	expect(
		(await service.preference("list-owner", { view: "scope:mine" })).sort,
	).toBe("name");
	expect(
		(await service.preference("list-owner", { view: segmentView })).sort,
	).toBe("lastActivityAt");
	expect(
		(await service.preference("list-owner", { view: "scope:all" }))
			.hiddenColumns,
	).toBeNull();
	expect(
		(await service.preference("list-other", { view: "scope:mine" })).version,
	).toBeNull();
	await expect(
		service.save("list-owner", {
			view: "scope:mine",
			hiddenColumns: [],
			sort: null,
			dir: null,
			version: null,
		}),
	).rejects.toThrow("其他窗口");
	const updated = await service.save("list-owner", {
		view: "scope:mine",
		hiddenColumns: [],
		sort: null,
		dir: null,
		version: 1,
	});
	expect(updated).toMatchObject({ hiddenColumns: [], sort: null, version: 2 });
	await expect(
		service.save("list-owner", {
			view: "scope:mine",
			hiddenColumns: ["tags"],
			sort: "name",
			dir: "asc",
			version: 1,
		}),
	).rejects.toThrow("其他窗口");
	await expect(
		service.preference("list-owner", { view: `segment:${otherSegment.id}` }),
	).rejects.toThrow("客群不存在");
	await expect(
		service.save("list-owner", {
			view: `segment:${otherSegment.id}`,
			hiddenColumns: [],
			sort: null,
			dir: null,
			version: null,
		}),
	).rejects.toThrow("客群不存在");
	await expect(
		service.preference("list-owner", { view: "scope:everyone" }),
	).rejects.toThrow();
	await expect(
		service.save("list-owner", {
			view: "scope:all",
			hiddenColumns: ["name;drop"],
			sort: null,
			dir: null,
			version: null,
		}),
	).rejects.toThrow();
	await db.customerSegment.delete({ where: { id: segment.id } });
	await expect(
		service.preference("list-owner", { view: segmentView }),
	).rejects.toThrow("客群不存在");
	expect(
		await db.customerListPreference.count({ where: { userId: "list-owner" } }),
	).toBe(2);
});

test("view preferences reject concurrent updates without losing the winner", async () => {
	const service = new CustomerListPreferencesService(db);
	const first = await service.save("list-owner", {
		view: "scope:followed",
		hiddenColumns: [],
		columnOrder: ["country", "name", "country"],
		sort: "name",
		dir: "asc",
		version: null,
	});
	expect(first.columnOrder).toEqual(["country", "name"]);
	const changes = await Promise.allSettled([
		service.save("list-owner", {
			view: "scope:followed",
			hiddenColumns: ["tags"],
			columnOrder: ["name", "country"],
			sort: "name",
			dir: "desc",
			version: first.version,
		}),
		service.save("list-owner", {
			view: "scope:followed",
			hiddenColumns: ["domain"],
			columnOrder: ["country", "name"],
			sort: "createdAt",
			dir: "asc",
			version: first.version,
		}),
	]);
	const winners = changes.filter((result) => result.status === "fulfilled");
	expect(winners).toHaveLength(1);
	expect(changes.filter((result) => result.status === "rejected")).toHaveLength(
		1,
	);
	const final = await service.preference("list-owner", {
		view: "scope:followed",
	});
	if (winners[0]?.status !== "fulfilled")
		throw Error("Concurrent winner missing");
	expect(final).toEqual(winners[0].value);
	expect(final.version).toBe(2);
	const initial = await Promise.allSettled([
		service.save("list-owner", {
			view: "pool:all",
			hiddenColumns: [],
			columnOrder: ["name"],
			sort: "name",
			dir: "asc",
			version: null,
		}),
		service.save("list-owner", {
			view: "pool:all",
			hiddenColumns: ["source"],
			sort: "releasedAt",
			dir: "desc",
			version: null,
		}),
	]);
	expect(
		initial.filter((result) => result.status === "fulfilled"),
	).toHaveLength(1);
	expect(initial.filter((result) => result.status === "rejected")).toHaveLength(
		1,
	);
	expect(
		(await service.preference("list-owner", { view: "pool:all" })).version,
	).toBe(1);
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: "pool-preference-role",
			name: "Pool reader",
			grants: [{ resource: "customer_pool", action: "read", scope: "all" }],
		},
	});
	await db.accessMember.create({
		data: { userId: "list-other", roleIds: ["pool-preference-role"] },
	});
	const pool = await service.save("list-other", {
		view: "pool:followed",
		hiddenColumns: ["source"],
		columnOrder: ["country", "name"],
		sort: "country",
		dir: "desc",
		version: null,
	});
	expect(pool.version).toBe(1);
	await expect(
		service.preference("list-other", { view: "scope:mine" }),
	).rejects.toThrow();
	await db.accessRole.update({
		where: { id: "pool-preference-role" },
		data: { grants: [] },
	});
	await expect(
		service.save("list-other", {
			view: "pool:followed",
			hiddenColumns: [],
			sort: "name",
			dir: "asc",
			version: 1,
		}),
	).rejects.toThrow();
	expect(
		(
			await db.customerListPreference.findUniqueOrThrow({
				where: { userId_view: { userId: "list-other", view: "pool:followed" } },
			})
		).version,
	).toBe(1);
});
