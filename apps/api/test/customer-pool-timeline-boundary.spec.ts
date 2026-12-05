import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { ordinaryActivityPoolBoundary } from "@crm/db/access-runtime";
import { NotFoundException } from "@nestjs/common";
import { ActivitiesService } from "../src/activities/activities.service";

test("timeline rows, all facet counts and personal tasks enforce every customer relationship boundary", async () => {
	const boundary = ordinaryActivityPoolBoundary();
	expect(boundary).toEqual({
		AND: [
			{
				OR: [
					{ companyId: null },
					{ company: { is: { poolState: "PRIVATE" } } },
				],
			},
			{
				OR: [
					{ contactId: null },
					{
						contact: {
							is: {
								OR: [
									{ companyId: null },
									{ company: { is: { poolState: "PRIVATE" } } },
								],
							},
						},
					},
				],
			},
			{
				OR: [
					{ dealId: null },
					{ deal: { is: { company: { is: { poolState: "PRIVATE" } } } } },
				],
			},
		],
	});
	let checks = 0;
	const inspect = (args: { where: { AND: unknown[] } }) => {
		checks += 1;
		expect(args.where.AND).toContainEqual(boundary);
	};
	const db = {
		customerActivitySettings: {
			findUnique: async () => ({ nonFollowerMail: true }),
		},
		activity: {
			findMany: async (args: { where: { AND: unknown[] } }) => {
				inspect(args);
				return [];
			},
			count: async (args: { where: { AND: unknown[] } }) => {
				inspect(args);
				return 0;
			},
		},
	} as unknown as Db;
	const service = new ActivitiesService(db, null as never);
	await service.timeline(
		{ companyId: "public", filter: "all", limit: 30 },
		"actor",
	);
	await service.timelineCounts({ contactId: "public-contact" }, "actor");
	await service.myTasks({ window: "overdue", limit: 30 }, "actor");
	expect(checks).toBe(8);
});

test("direct task completion rejects a public customer task before any update", async () => {
	let reads = 0;
	let writes = 0;
	const db = {
		$transaction: async function <T>(operation: (tx: Db) => Promise<T>) {
			return operation(this as unknown as Db);
		},
		activity: {
			findUnique: async (args: { where: { id: string; AND: unknown[] } }) => {
				reads += 1;
				expect(args.where.id).toBe("public-task");
				expect(args.where.AND).toContainEqual(ordinaryActivityPoolBoundary());
				return null;
			},
			update: async () => {
				writes += 1;
				throw new Error("must not update");
			},
		},
	} as unknown as Db;
	await expect(
		new ActivitiesService(db, null as never).complete(
			"public-task",
			true,
			"admin",
		),
	).rejects.toBeInstanceOf(NotFoundException);
	expect(reads).toBe(1);
	expect(writes).toBe(0);
});
