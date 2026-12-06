import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, Prisma } from "@crm/db";
import {
	customerMonitorAccess,
	customerMonitorFacts,
	readableCustomerMonitor,
} from "@crm/db/customer-monitor";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { processCustomerMonitorRun } from "../../agent/agent/lib/customer-monitor";
import { AccessService } from "../src/access/access.service";
import { customerPoolForecast } from "../src/companies/customer-pool-forecast";
import { customerSegmentFilters } from "../src/companies/customer-segments.contracts";
import { CustomerSegmentsService } from "../src/companies/customer-segments.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_nonempty_20261019_[a-f0-9]{32}$/.test(address.pathname))
)
	throw Error("Owned QA database required");

const fixtureOwner = `monitor-owner-${randomUUID()}`;
let cleanupWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	if (!isOwnedTestDatabase()) return;
	cleanupWorkspace = await createOwnedCustomerWorkspace();
	await db.user.create({
		data: {
			id: fixtureOwner,
			name: "Monitoring fixture owner",
			email: `${fixtureOwner}@example.test`,
		},
	});
	await db.member.create({
		data: {
			id: fixtureOwner,
			userId: fixtureOwner,
			organizationId: WORKSPACE_ID,
			createdAt: new Date(),
			role: "owner",
		},
	});
});
afterAll(async () => {
	if (cleanupWorkspace) {
		await db.user.delete({ where: { id: fixtureOwner } });
		await cleanupWorkspace();
	}
});

test("sidebar counts, future pool eligibility, monitor provenance, invalidation and replay", async () => {
	const owner = (await db.member.findFirstOrThrow({ where: { role: "owner" } }))
		.userId;
	const id = `r50-${randomUUID()}`;
	const now = new Date();
	const company = await db.company.create({
		data: {
			id,
			name: id,
			ownerId: owner,
			createdAt: new Date(now.getTime() - 25 * 86_400_000),
			country: "France",
		},
	});
	const group = await db.customerGroup.create({
		data: { name: id, createdById: owner },
	});
	await db.customerGroupMembership.create({
		data: { companyId: id, groupId: group.id, createdById: owner },
	});
	const rule = await db.customerPoolRule.create({
		data: {
			name: id,
			enabled: true,
			target: { kind: "GROUP", groupId: group.id },
			condition: "NO_CONTACT",
			days: 30,
			startsAt: new Date(now.getTime() + 2 * 86_400_000),
			createdById: owner,
			configuredById: owner,
		},
	});
	const segment = await db.customerSegment.create({
		data: {
			userId: owner,
			name: id.slice(0, 32),
			normalizedName: id,
			filters: customerSegmentFilters.parse({
				group: group.id,
				country: "France",
			}),
		},
	});
	let runId = "";
	try {
		const service = new CustomerSegmentsService(db, new AccessService(db));
		expect((await service.counts(owner, "all"))[segment.id]).toBe(1);
		const forecast = await customerPoolForecast(db, { id }, now);
		expect(forecast.rows).toHaveLength(1);
		expect(forecast.rows[0]?.dueAt).toBe(
			new Date(now.getTime() + 5 * 86_400_000).toISOString(),
		);
		await db.activity.create({
			data: {
				id: `${id}-call`,
				companyId: id,
				type: "CALL",
				createdById: owner,
				occurredAt: now,
			},
		});
		expect((await customerPoolForecast(db, { id }, now)).rows).toHaveLength(0);
		await db.activity.delete({ where: { id: `${id}-call` } });
		const access = await customerMonitorAccess(db, owner);
		const run = await db.customerMonitorRun.create({
			data: {
				userId: owner,
				accessHash: access.hash,
				cursor: id,
				checkedAt: now,
			},
		});
		runId = run.id;
		const facts = await customerMonitorFacts(db, owner, id, now);
		expect(facts).not.toBeNull();
		await db.customerMonitorSignal.create({
			data: {
				runId,
				companyId: id,
				category: "FOLLOW_UP",
				priority: "NORMAL",
				summary: "Synthetic follow-up",
				reason: "Fixture evidence",
				action: "Review",
				confidence: 0.8,
				inputHash: facts!.inputHash,
				evidence: facts!.facts as Prisma.InputJsonValue,
			},
		});
		await db.customerMonitorRun.update({
			where: { id: runId },
			data: { status: "COMPLETE", completedAt: now },
		});
		expect(
			(await readableCustomerMonitor(db, owner, now)).signals.map(
				(row) => row.companyId,
			),
		).toContain(id);
		await db.company.update({
			where: { id },
			data: { description: "Changed evidence" },
		});
		expect(
			(await readableCustomerMonitor(db, owner, new Date())).signals.map(
				(row) => row.companyId,
			),
		).not.toContain(id);
		await db.company.update({
			where: { id },
			data: {
				poolState: "PUBLIC",
				ownerId: null,
				poolEnteredAt: now,
				poolEntryMethod: "MANUAL",
			},
		});
		expect((await service.counts(owner, "all"))[segment.id]).toBe(0);
		expect(await customerMonitorFacts(db, owner, id, new Date())).toBeNull();
		await db.customerMonitorRun.update({
			where: { id: runId },
			data: {
				status: "RUNNING",
				leaseToken: "other-worker",
				leaseUntil: new Date(Date.now() + 60_000),
			},
		});
		let called = false;
		await processCustomerMonitorRun(runId, db, async () => {
			called = true;
			return { signals: [], modelId: "test" };
		});
		expect(called).toBe(false);
		expect(
			(await db.customerMonitorRun.findUniqueOrThrow({ where: { id: runId } }))
				.leaseToken,
		).toBe("other-worker");
	} finally {
		if (runId) await db.customerMonitorRun.delete({ where: { id: runId } });
		await db.customerSegment.delete({ where: { id: segment.id } });
		await db.customerPoolRule.delete({ where: { id: rule.id } });
		await db.company.delete({ where: { id: company.id } });
		await db.customerGroup.delete({ where: { id: group.id } });
	}
}, 30_000);

test("disabled users cannot read monitoring evidence or continue queued analysis", async () => {
	const id = `r50-user-${randomUUID()}`;
	let runId = "";
	await db.user.create({
		data: {
			id,
			name: "Synthetic monitoring permission test",
			email: `${id}@example.invalid`,
		},
	});
	try {
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: "workspace",
				role: "member",
				createdAt: new Date(),
			},
		});
		const access = await customerMonitorAccess(db, id);
		const run = await db.customerMonitorRun.create({
			data: { userId: id, accessHash: access.hash },
		});
		runId = run.id;
		await db.user.update({ where: { id }, data: { disabledAt: new Date() } });
		await expect(readableCustomerMonitor(db, id)).rejects.toThrow(
			"Monitor access unavailable",
		);
		let called = false;
		await processCustomerMonitorRun(run.id, db, async () => {
			called = true;
			return { signals: [], modelId: "test" };
		});
		expect(called).toBe(false);
		expect(
			(await db.customerMonitorRun.findUniqueOrThrow({ where: { id: run.id } }))
				.status,
		).toBe("FAILED");
	} finally {
		if (runId) await db.customerMonitorRun.delete({ where: { id: runId } });
		await db.user.delete({ where: { id } });
	}
}, 30_000);

test("monitor worker persists grounded output once, carries ignored evidence and expires old results", async () => {
	const owner = (await db.member.findFirstOrThrow({ where: { role: "owner" } }))
		.userId;
	const id = `zz-r50-${randomUUID()}`;
	const runs: string[] = [];
	await db.company.create({ data: { id, name: id, ownerId: owner } });
	await db.activity.create({
		data: {
			id: `${id}-task`,
			companyId: id,
			createdById: owner,
			type: "TASK",
			subject: "Fixture request for quotation",
			dueAt: new Date(Date.now() + 86_400_000),
		},
	});
	try {
		const access = await customerMonitorAccess(db, owner);
		let calls = 0;
		const analyze: Parameters<typeof processCustomerMonitorRun>[2] = async (
			_facts,
		) => {
			calls++;
			return {
				modelId: "test-analyzer-not-live-ai",
				signals: [
					{
						category: "FOLLOW_UP",
						proposals: [],
						subgroup: "QUOTE",
						priority: "NORMAL",
						summary: "Fixture quotation",
						reason: "Fixture task",
						action: "Review fixture",
						confidence: 0.8,
						dueAt: null,
						evidenceIds: [`activity:${id}-task`],
					},
				],
			};
		};
		for (let iteration = 0; iteration < 2; iteration++) {
			const run = await db.customerMonitorRun.create({
				data: { userId: owner, accessHash: access.hash, cursor: "zz-r50-" },
			});
			runs.push(run.id);
			await processCustomerMonitorRun(run.id, db, analyze);
			expect(
				(
					await db.customerMonitorRun.findUniqueOrThrow({
						where: { id: run.id },
					})
				).status,
			).toBe("COMPLETE");
			await processCustomerMonitorRun(run.id, db, analyze);
			expect(calls).toBe(iteration + 1);
			const signals = await db.customerMonitorSignal.findMany({
				where: { runId: run.id },
			});
			expect(signals).toHaveLength(1);
			expect(JSON.stringify(signals[0]?.evidence)).toContain(`${id}-task`);
			if (iteration === 0)
				await db.customerMonitorSignal.update({
					where: { id: signals[0]!.id },
					data: { ignoredAt: new Date() },
				});
			else expect(signals[0]?.ignoredAt).not.toBeNull();
		}
		const latest = await readableCustomerMonitor(
			db,
			owner,
			new Date(Date.now() + 25 * 60 * 60_000),
		);
		expect(latest.stale).toBe(true);
		expect(latest.signals).toHaveLength(0);
	} finally {
		await db.customerMonitorRun.deleteMany({ where: { id: { in: runs } } });
		await db.company.delete({ where: { id } });
	}
}, 30_000);
