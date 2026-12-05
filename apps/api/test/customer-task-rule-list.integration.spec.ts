import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { CustomerFollowTaskSettingsService } from "../src/companies/customer-follow-task-settings.service";

test("unified task rules paginate both types in a single authorized snapshot", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw new Error("Owned disposable database required");
	const token = randomUUID();
	const userId = `task-list-${token}`;
	try {
		await db.user.create({
			data: {
				id: userId,
				name: "Owned task list user",
				email: `${token}@example.test`,
			},
		});
		await ensureWorkspaceMembership(userId);
		await db.member.update({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
			data: { role: "owner" },
		});
		const common = {
			name: `Owned ${token}`,
			description: "",
			enabled: false,
			executorMode: "MEMBER" as const,
			memberIds: [userId],
			target: { mode: "ALL" },
			createdById: userId,
			configuredById: userId,
			createdAt: new Date("2026-10-11T00:00:00Z"),
		};
		await db.customerFollowTaskRule.createMany({
			data: Array.from({ length: 30 }, (_, index) => ({
				...common,
				id: `${token}-${String(index).padStart(2, "0")}`,
				days: 30,
				reminderDays: 3,
				description: index === 29 ? "Search Needle" : "",
				target: index === 29 ? { mode: "BROKEN" } : common.target,
			})),
		});
		await db.customerMailReplyTaskRule.createMany({
			data: Array.from({ length: 30 }, (_, index) => ({
				...common,
				id: `${token}-${String(index).padStart(2, "0")}`,
				deadlineMinutes: 720,
				reminderMinutes: 30,
				description: index === 29 ? "Search Needle" : "",
				effectiveTime:
					index === 29
						? { timeZone: "INVALID" }
						: { timeZone: "UTC", weekdays: [1], start: "00:00", end: "23:59" },
			})),
		});
		await db.customerFollowTaskRule.create({
			data: {
				...common,
				id: `${token}-deleted`,
				days: 30,
				reminderDays: 3,
				deletedAt: new Date(),
			},
		});
		await db.customerMailReplyTaskRule.create({
			data: {
				...common,
				id: `${token}-deleted`,
				deadlineMinutes: 720,
				reminderMinutes: 30,
				effectiveTime: {},
				deletedAt: new Date(),
			},
		});
		const service = new CustomerFollowTaskSettingsService(db);
		const first = await service.listAll(userId, {
			page: 1,
			pageSize: 50,
			q: token,
		});
		expect(first.total).toBe(60);
		expect(first.rows).toHaveLength(50);
		expect(first.rows[0]?.taskType).toBe("REPLY_EMAIL");
		expect(first.rows[1]?.taskType).toBe("FOLLOW_CUSTOMER");
		expect(first.rows[0]?.rule.id).toBe(first.rows[1]?.rule.id);
		expect(first.rows[1]?.rule.targetInvalid).toBe(true);
		expect(first.rows[1]?.rule.target).toBeNull();
		expect(first.rows[0]?.rule.creator?.name).toBe("Owned task list user");
		const second = await service.listAll(userId, {
			page: 2,
			pageSize: 50,
			q: token,
		});
		expect(second.total).toBe(60);
		expect(second.rows).toHaveLength(10);
		const all = [...first.rows, ...second.rows].map(
			(entry) => `${entry.taskType}:${entry.rule.id}`,
		);
		expect(new Set(all).size).toBe(60);
		const paged: string[] = [];
		for (let page = 1; page <= 9; page++) {
			const result = await service.listAll(userId, {
				page,
				pageSize: 7,
				q: token,
			});
			expect(result.total).toBe(60);
			paged.push(
				...result.rows.map((entry) => `${entry.taskType}:${entry.rule.id}`),
			);
		}
		expect(paged).toEqual(all);
		const found = await service.listAll(userId, {
			page: 1,
			pageSize: 50,
			q: "search needle",
		});
		expect(found.total).toBe(2);
		expect(found.rows.map((row) => row.taskType)).toEqual([
			"REPLY_EMAIL",
			"FOLLOW_CUSTOMER",
		]);
		const beyond = await service.listAll(userId, {
			page: 3,
			pageSize: 50,
			q: token,
		});
		expect(beyond.total).toBe(60);
		expect(beyond.rows).toHaveLength(0);
		expect(
			(
				await service.listAll(userId, {
					q: "' OR 1=1 --",
					page: 1,
					pageSize: 50,
				})
			).total,
		).toBe(0);
		await db.member.update({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
			data: { role: "member" },
		});
		await expect(
			service.listAll(userId, { page: 1, pageSize: 50, q: token }),
		).rejects.toThrow();
		await db.member.update({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
			data: { role: "owner" },
		});
		await db.user.update({
			where: { id: userId },
			data: { disabledAt: new Date() },
		});
		await expect(
			service.listAll(userId, { page: 1, pageSize: 50, q: token }),
		).rejects.toThrow();
	} finally {
		await db.customerFollowTaskRule.deleteMany({
			where: { createdById: userId },
		});
		await db.customerMailReplyTaskRule.deleteMany({
			where: { createdById: userId },
		});
		await db.user.deleteMany({ where: { id: userId } });
		await db.$disconnect();
	}
});
