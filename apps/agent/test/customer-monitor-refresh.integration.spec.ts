import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { enqueueCustomerMonitorRefreshes } from "../agent/lib/customer-monitor";
import { requireIsolatedTaskDatabase } from "./support/isolated-task-database";

test("the monitor sweep skips recent or running checks and concurrent sweeps enqueue only once", async () => {
	requireIsolatedTaskDatabase();
	const userId = `monitor-${crypto.randomUUID()}`;
	const previous = new Date(Date.now() - 24 * 60 * 60_000);
	const where = { userId };
	try {
		await db.organization.upsert({
			where: { id: WORKSPACE_ID },
			update: {},
			create: {
				id: WORKSPACE_ID,
				name: "Test workspace",
				slug: WORKSPACE_ID,
				createdAt: new Date(),
			},
		});
		await db.user.create({
			data: { id: userId, name: "Monitor", email: `${userId}@example.test` },
		});
		await db.member.create({
			data: {
				id: userId,
				organizationId: WORKSPACE_ID,
				userId,
				role: "member",
				createdAt: new Date(),
			},
		});
		const run = { userId, accessHash: "old", status: "COMPLETE" };
		await db.customerMonitorRun.create({
			data: { ...run, checkedAt: previous },
		});
		const latest = await db.customerMonitorRun.create({ data: run });
		await enqueueCustomerMonitorRefreshes();
		expect(await db.customerMonitorRun.count({ where })).toBe(2);
		await db.customerMonitorRun.update({
			where: { id: latest.id },
			data: {
				checkedAt: new Date(previous.getTime() + 60_000),
				status: "RUNNING",
			},
		});
		await enqueueCustomerMonitorRefreshes();
		expect(await db.customerMonitorRun.count({ where })).toBe(2);
		await db.customerMonitorRun.update({
			where: { id: latest.id },
			data: { status: "COMPLETE" },
		});
		await Promise.all([
			enqueueCustomerMonitorRefreshes(),
			enqueueCustomerMonitorRefreshes(),
		]);
		const queued = await db.customerMonitorRun.findMany({
			where: { ...where, status: "QUEUED" },
		});
		expect(queued).toHaveLength(1);
		expect(queued[0]?.accessHash).not.toBe("old");
	} finally {
		await db.customerMonitorRun.deleteMany({ where });
		await db.member.deleteMany({ where });
		await db.user.deleteMany({ where: { id: userId } });
	}
});
