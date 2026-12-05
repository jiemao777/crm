import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, Prisma } from "@crm/db";
import {
	customerMonitorAccess,
	customerMonitorFacts,
} from "@crm/db/customer-monitor";
import { validateMonitorProposals } from "@crm/db/customer-monitor-proposals";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { CompaniesService } from "../src/companies/companies.service";
import { CustomerMonitorService } from "../src/companies/customer-monitor.service";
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

test("monitor updates select only grounded fields, audit sources and reject replay/stale values", async () => {
	const userId = (
		await db.member.findFirstOrThrow({ where: { role: "owner" } })
	).userId;
	const id = `r51-${randomUUID()}`;
	const body =
		"Synthetic fixture: our address is 12 Test Street and our phone is 123456789.";
	await db.company.create({ data: { id, name: id, ownerId: userId } });
	await db.activity.create({
		data: {
			id: `${id}-source`,
			companyId: id,
			createdById: userId,
			type: "NOTE",
			body,
		},
	});
	const now = new Date();
	const facts = (await customerMonitorFacts(db, userId, id, now))!;
	const proposals = [
		{
			field: "address",
			currentValue: null,
			proposedValue: "12 Test Street",
			evidenceId: `activity:${id}-source`,
			quote: body,
		},
		{
			field: "phone",
			currentValue: null,
			proposedValue: "123456789",
			evidenceId: `activity:${id}-source`,
			quote: body,
		},
	];
	const run = await db.customerMonitorRun.create({
		data: {
			userId,
			accessHash: (await customerMonitorAccess(db, userId)).hash,
			status: "COMPLETE",
			checkedAt: now,
		},
	});
	const signal = await db.customerMonitorSignal.create({
		data: {
			runId: run.id,
			companyId: id,
			category: "PROFILE_CHANGED",
			priority: "NORMAL",
			summary: "Synthetic",
			reason: "Synthetic",
			action: "Review",
			confidence: 0.8,
			inputHash: facts.inputHash,
			evidence: facts.facts as Prisma.InputJsonValue,
			proposals,
		},
	});
	const companies = new CompaniesService(
		db,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
	);
	try {
		expect(validateMonitorProposals(proposals, facts.facts, now)).toHaveLength(
			2,
		);
		expect(() =>
			validateMonitorProposals(
				proposals,
				[
					...facts.facts,
					{
						id: "history:newer",
						type: "history",
						at: new Date(now.getTime() + 1000).toISOString(),
						data: { changes: [{ field: "address" }] },
					},
				],
				now,
			),
		).toThrow("supersedes");
		expect(() =>
			validateMonitorProposals(
				[{ ...proposals[0], proposedValue: "Invented" }],
				facts.facts,
				now,
			),
		).toThrow();
		expect(() =>
			validateMonitorProposals(
				[{ ...proposals[0], currentValue: "Wrong" }],
				facts.facts,
				now,
			),
		).toThrow();
		await expect(
			companies.update(id, {}, userId, { id: signal.id, fields: ["ownerId"] }),
		).rejects.toThrow();
		await companies.update(id, {}, userId, {
			id: signal.id,
			fields: ["address"],
			values: { address: "12 Test Street, reviewed" },
		});
		const updated = await db.company.findUniqueOrThrow({ where: { id } });
		expect(updated.address).toBe("12 Test Street, reviewed");
		expect(updated.phone).toBeNull();
		expect(
			await db.customerHistoryEvent.count({
				where: { companyId: id, kind: "COMPANY_EDIT" },
			}),
		).toBe(1);
		expect(
			JSON.stringify(
				(
					await db.accessAudit.findFirstOrThrow({
						where: { targetId: id, action: "customer_monitor.apply_fields" },
					})
				).after,
			),
		).toContain(`${id}-source`);
		await expect(
			companies.update(id, {}, userId, { id: signal.id, fields: ["phone"] }),
		).rejects.toThrow();
	} finally {
		await db.customerMonitorRun.delete({ where: { id: run.id } });
		await db.accessAudit.deleteMany({ where: { targetId: id } });
		await db.company.delete({ where: { id } });
	}
});

test("monitor email generation uses evidence, preserves drafts and rejects changed source after generation", async () => {
	const userId = (
		await db.member.findFirstOrThrow({ where: { role: "owner" } })
	).userId;
	const id = `r51-${randomUUID()}`;
	await db.company.create({ data: { id, name: id, ownerId: userId } });
	const now = new Date();
	const facts = (await customerMonitorFacts(db, userId, id, now))!;
	const run = await db.customerMonitorRun.create({
		data: {
			userId,
			accessHash: facts.accessHash,
			status: "COMPLETE",
			checkedAt: now,
		},
	});
	const signal = await db.customerMonitorSignal.create({
		data: {
			runId: run.id,
			companyId: id,
			category: "FOLLOW_UP",
			priority: "NORMAL",
			summary: "Synthetic inquiry",
			reason: "Synthetic",
			action: "Review",
			confidence: 0.8,
			inputHash: facts.inputHash,
			evidence: facts.facts as Prisma.InputJsonValue,
		},
	});
	const service = new CustomerMonitorService(db, new AccessService(db));
	const previousFetch = globalThis.fetch;
	const previousSecret = process.env.AGENT_BRIDGE_SECRET;
	const drafts = await db.emailDraft.count();
	try {
		process.env.AGENT_BRIDGE_SECRET = "isolated-test";
		globalThis.fetch = (async (
			_url: Parameters<typeof fetch>[0],
			options?: RequestInit,
		) => {
			expect(String(options?.body)).toContain(`company:${id}`);
			return Response.json({
				subject: "Synthetic subject",
				body: "Synthetic draft for review",
				needsReview: true,
			});
		}) as unknown as typeof fetch;
		expect((await service.generateMail(userId, signal.id, "en")).subject).toBe(
			"Synthetic subject",
		);
		globalThis.fetch = (async () =>
			new Response("Unavailable", { status: 503 })) as unknown as typeof fetch;
		await expect(service.generateMail(userId, signal.id, "en")).rejects.toThrow(
			"邮件未生成",
		);
		globalThis.fetch = (async () => {
			await db.company.update({
				where: { id },
				data: { description: "Changed during generation" },
			});
			return Response.json({
				subject: "Synthetic",
				body: "Synthetic",
				needsReview: true,
			});
		}) as unknown as typeof fetch;
		await expect(service.generateMail(userId, signal.id, "en")).rejects.toThrow(
			"生成期间资料或权限已变化",
		);
		expect(await db.emailDraft.count()).toBe(drafts);
	} finally {
		globalThis.fetch = previousFetch;
		if (previousSecret === undefined) delete process.env.AGENT_BRIDGE_SECRET;
		else process.env.AGENT_BRIDGE_SECRET = previousSecret;
		await db.customerMonitorRun.delete({ where: { id: run.id } });
		await db.accessAudit.deleteMany({ where: { targetId: id } });
		await db.company.delete({ where: { id } });
	}
});
