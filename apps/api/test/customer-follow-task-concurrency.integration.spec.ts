import { expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { z } from "zod";
import { CustomerFollowTaskGenerationService } from "../src/companies/customer-follow-task-generation.service";
import { CustomerFollowTaskReconcileService } from "../src/companies/customer-follow-task-reconcile.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const target = new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();

const resultSchema = z.object({
	created: z.boolean().optional(),
	changed: z.boolean().optional(),
});
function runWorker(mode: string, actor: string, taskId: string, now: string) {
	const worker = new URL(
		"./customer-follow-task-concurrency.worker.ts",
		import.meta.url,
	).pathname.replace(/^\/([A-Z]:)/, "$1");
	return new Promise<z.infer<typeof resultSchema>>((resolve, reject) => {
		execFile(
			process.execPath,
			[worker, mode, actor, taskId, now],
			{ windowsHide: true, timeout: 15000 },
			(error, stdout) => {
				if (error) {
					reject(error);
					return;
				}
				try {
					const line = stdout
						.split(/\r?\n/)
						.find((value) => value.startsWith("FOLLOW_TASK_RESULT:"));
					if (!line) throw new Error("Worker result missing");
					resolve(
						resultSchema.parse(
							JSON.parse(line.slice("FOLLOW_TASK_RESULT:".length)),
						),
					);
				} catch (failure) {
					reject(failure);
				}
			},
		);
	});
}

async function runWorkers(
	mode: string,
	actor: string,
	taskId: string,
	now: string,
) {
	const results = await Promise.allSettled(
		Array.from({ length: 3 }, () => runWorker(mode, actor, taskId, now)),
	);
	const values: z.infer<typeof resultSchema>[] = [];
	for (const result of results) {
		if (result.status === "rejected") throw result.reason;
		values.push(result.value);
	}
	return values;
}

test("independent SQL transactions generate and complete one task with one audit each", async () => {
	const actor = `follow-concurrent-${randomUUID()}`;
	const existingSettings = await db.customerFollowRuleSettings.findUnique({
		where: { section: "FOLLOW_UP" },
	});
	if (existingSettings)
		throw new Error(
			"Empty follow-up settings required for isolated concurrency fixtures",
		);
	const policy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	const workspace = await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
		select: { id: true },
	});
	try {
		await db.$transaction(async (tx) => {
			await tx.organization.upsert({
				where: { id: WORKSPACE_ID },
				create: {
					id: WORKSPACE_ID,
					name: actor,
					slug: actor,
					createdAt: new Date(),
				},
				update: {},
			});
			await tx.user.create({
				data: { id: actor, name: actor, email: `${actor}@example.test` },
			});
			await tx.member.create({
				data: {
					id: actor,
					userId: actor,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			});
			await tx.accessPolicy.upsert({
				where: { id: WORKSPACE_ID },
				create: { id: WORKSPACE_ID, enabled: true },
				update: { enabled: true },
			});
			await tx.accessRole.create({
				data: {
					id: actor,
					name: actor,
					grants: [
						{ resource: "settings", action: "manage", scope: "all" },
						{ resource: "company", action: "read", scope: "own" },
					],
				},
			});
			await tx.accessMember.create({
				data: { userId: actor, roleIds: [actor] },
			});
			await tx.customerFollowRuleSettings.create({
				data: {
					section: "FOLLOW_UP",
					events: ["refer_follow_remark"],
					updatedById: actor,
				},
			});
			await tx.company.create({
				data: { id: actor, name: actor, ownerId: actor },
			});
			await tx.activity.create({
				data: {
					id: actor,
					companyId: actor,
					createdById: actor,
					type: "NOTE",
					createdAt: new Date("2026-10-01T00:00:00Z"),
				},
			});
			await tx.customerFollowTaskRule.create({
				data: {
					id: actor,
					name: actor,
					description: "isolated concurrency",
					enabled: true,
					roleIds: [actor],
					target: { mode: "ALL" },
					days: 30,
					reminderDays: 3,
					createdById: actor,
					configuredById: actor,
				},
			});
		});
		const generator = new CustomerFollowTaskGenerationService(db);
		const results = await Promise.all(
			Array.from({ length: 3 }, () =>
				generator.generate(
					actor,
					actor,
					actor,
					new Date("2026-10-09T00:00:00Z"),
				),
			),
		);
		expect(results.filter((result) => result.created)).toHaveLength(1);
		expect(
			await db.customerFollowTask.count({ where: { ruleId: actor } }),
		).toBe(1);
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "customer_follow_task.create" },
			}),
		).toBe(1);
		const task = await db.customerFollowTask.findFirstOrThrow({
			where: { ruleId: actor },
		});
		await db.activity.create({
			data: {
				id: `${actor}-next`,
				companyId: actor,
				createdById: actor,
				type: "NOTE",
				createdAt: new Date("2026-10-08T00:00:00Z"),
			},
		});
		const reconcile = new CustomerFollowTaskReconcileService(db);
		const completed = await Promise.all(
			Array.from({ length: 3 }, () =>
				reconcile.reconcile(task.id, new Date("2026-10-09T00:00:00Z")),
			),
		);
		expect(completed.filter((result) => result.changed)).toHaveLength(1);
		expect(
			await db.customerFollowTask.findUnique({ where: { id: task.id } }),
		).toMatchObject({ status: "COMPLETED", version: 2 });
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "customer_follow_task.complete" },
			}),
		).toBe(1);
		const generatedProcesses = await runWorkers(
			"generate",
			actor,
			actor,
			"2026-10-09T00:00:00Z",
		);
		expect(generatedProcesses.filter((result) => result.created)).toHaveLength(
			1,
		);
		const processTask = await db.customerFollowTask.findFirstOrThrow({
			where: { ruleId: actor, status: "PENDING" },
		});
		await db.activity.create({
			data: {
				id: `${actor}-process`,
				companyId: actor,
				createdById: actor,
				type: "NOTE",
				createdAt: new Date("2026-10-09T12:00:00Z"),
			},
		});
		const completedProcesses = await runWorkers(
			"reconcile",
			actor,
			processTask.id,
			"2026-10-10T00:00:00Z",
		);
		expect(completedProcesses.filter((result) => result.changed)).toHaveLength(
			1,
		);
		expect(
			await db.customerFollowTask.findUnique({ where: { id: processTask.id } }),
		).toMatchObject({ status: "COMPLETED", version: 2 });
		expect(
			await db.accessAudit.count({
				where: {
					targetId: processTask.id,
					action: "customer_follow_task.create",
				},
			}),
		).toBe(1);
		expect(
			await db.accessAudit.count({
				where: {
					targetId: processTask.id,
					action: "customer_follow_task.complete",
				},
			}),
		).toBe(1);
	} finally {
		await db.$transaction(async (tx) => {
			await tx.accessAudit.deleteMany({ where: { actorId: actor } });
			await tx.customerFollowTask.deleteMany({ where: { ruleId: actor } });
			await tx.customerFollowTaskRule.deleteMany({ where: { id: actor } });
			await tx.activity.deleteMany({ where: { createdById: actor } });
			await tx.company.deleteMany({ where: { id: actor } });
			await tx.customerFollowRuleSettings.deleteMany({
				where: { section: "FOLLOW_UP", updatedById: actor },
			});
			await tx.accessMember.deleteMany({ where: { userId: actor } });
			await tx.accessRole.deleteMany({ where: { id: actor } });
			await tx.member.deleteMany({ where: { id: actor } });
			await tx.user.deleteMany({ where: { id: actor } });
			if (policy)
				await tx.accessPolicy.update({
					where: { id: WORKSPACE_ID },
					data: { enabled: policy.enabled },
				});
			else await tx.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
			if (!workspace)
				await tx.organization.deleteMany({ where: { id: WORKSPACE_ID } });
		});
	}
	expect(await db.user.count({ where: { id: actor } })).toBe(0);
	expect(await db.customerFollowTask.count({ where: { ruleId: actor } })).toBe(
		0,
	);
}, 45000);
