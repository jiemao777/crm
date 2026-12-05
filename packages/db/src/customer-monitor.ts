import { createHash } from "node:crypto";
import { z } from "zod";
import { grantScopes, parseGrants } from "./access-policy";
import { activeAccessMember, recordAccessScope } from "./access-runtime";
import type { Db } from "./client";
import { monitorProposals } from "./customer-monitor-proposals";
import type { Prisma } from "./generated/prisma/client";
import { ownMailMessages } from "./mail-access";
import { WORKSPACE_ID } from "./workspace";

export const MONITOR_CATEGORIES = [
	"FOLLOW_UP",
	"NEGOTIATING",
	"PROFILE_CHANGED",
	"DORMANT",
] as const;
export const monitorOutput = z.object({
	signals: z
		.array(
			z.object({
				category: z.enum(MONITOR_CATEGORIES),
				proposals: monitorProposals.default([]),
				subgroup: z
					.enum(["QUOTE", "BLOCKED", "HIGH", "MEDIUM", "LOW", "NONE"])
					.nullable(),
				priority: z.enum(["NORMAL", "URGENT"]),
				summary: z.string().min(1).max(300),
				reason: z.string().min(1).max(1500),
				action: z.string().min(1).max(800),
				dueAt: z.string().datetime().nullable(),
				confidence: z.number().min(0).max(1),
				evidenceIds: z.array(z.string()).min(1).max(12),
			}),
		)
		.max(4),
});

export const monitorHash = (value: unknown) =>
	createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function customerMonitorAccess(db: Db, userId: string) {
	if (!(await activeAccessMember(db, userId)))
		throw new Error("Monitor access unavailable");
	const [company, activity, policy, member] = await Promise.all([
		recordAccessScope(db, userId, "company"),
		recordAccessScope(db, userId, "followup"),
		db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		db.accessMember.findUnique({ where: { userId } }),
	]);
	const roles = await db.accessRole.findMany({
		where: { id: { in: member?.roleIds ?? [] } },
		orderBy: { id: "asc" },
	});
	const membership = await db.member.findUnique({
		where: { organizationId_userId: { organizationId: WORKSPACE_ID, userId } },
		select: { role: true },
	});
	const canMail =
		!policy?.enabled ||
		["owner", "admin"].includes(membership?.role ?? "") ||
		grantScopes(
			roles.flatMap((row) => parseGrants(row.grants)),
			"mail",
			"read",
		).length > 0;
	const hash = monitorHash({
		userId,
		company,
		activity,
		policy,
		member,
		roles,
		membership,
	});
	return {
		company: company as Prisma.CompanyWhereInput,
		activity: activity as Prisma.ActivityWhereInput,
		hash,
		canMail,
	};
}

export async function customerMonitorFacts(
	db: Db,
	userId: string,
	companyId: string,
	at: Date,
) {
	const access = await customerMonitorAccess(db, userId);
	const company = await db.company.findFirst({
		where: {
			AND: [
				access.company,
				{ id: companyId, poolState: "PRIVATE", recycleEntry: null },
			],
		},
		select: {
			id: true,
			name: true,
			description: true,
			website: true,
			industry: true,
			country: true,
			address: true,
			city: true,
			phone: true,
			customerType: true,
			createdAt: true,
			updatedAt: true,
		},
	});
	if (!company) return null;
	const [activities, deals, changes, messages] = await Promise.all([
		db.activity.findMany({
			where: {
				AND: [
					access.activity,
					{
						companyId,
						emailThreadId: null,
						calendarEventId: null,
						contactId: null,
						dealId: null,
						createdAt: { lte: at },
					},
				],
			},
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			take: 40,
			select: {
				id: true,
				type: true,
				subject: true,
				body: true,
				occurredAt: true,
				dueAt: true,
				completedAt: true,
				createdAt: true,
				updatedAt: true,
			},
		}),
		db.deal.findMany({
			where: { companyId, ownerId: userId, createdAt: { lte: at } },
			orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
			take: 20,
			select: {
				id: true,
				name: true,
				stage: true,
				productSummary: true,
				expectedCloseDate: true,
				quotedAt: true,
				lastActivityAt: true,
				updatedAt: true,
			},
		}),
		db.customerHistoryEvent.findMany({
			where: {
				companyId,
				kind: "COMPANY_EDIT",
				contactId: null,
				createdAt: { gte: new Date(at.getTime() - 30 * 86_400_000), lte: at },
			},
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			take: 20,
			select: { id: true, changes: true, createdAt: true },
		}),
		access.canMail
			? db.emailMessage.findMany({
					where: {
						AND: [
							ownMailMessages(userId),
							{
								deletedAt: null,
								personalStates: { none: { userId, deletedAt: { not: null } } },
								thread: { companyId },
								sentAt: { lte: at },
							},
						],
					},
					orderBy: [{ sentAt: "desc" }, { id: "desc" }],
					take: 30,
					select: {
						id: true,
						subject: true,
						snippet: true,
						sentAt: true,
						direction: true,
					},
				})
			: [],
	]);
	const facts = [
		{
			id: `company:${company.id}`,
			type: "company",
			at: company.updatedAt.toISOString(),
			data: company,
		},
		...activities.map((row) => ({
			id: `activity:${row.id}`,
			type: "activity",
			at: row.updatedAt.toISOString(),
			data: row,
		})),
		...deals.map((row) => ({
			id: `deal:${row.id}`,
			type: "deal",
			at: row.updatedAt.toISOString(),
			data: row,
		})),
		...changes.map((row) => ({
			id: `history:${row.id}`,
			type: "history",
			at: row.createdAt.toISOString(),
			data: row,
		})),
		...messages.map((row) => ({
			id: `mail:${row.id}`,
			type: "mail",
			at: row.sentAt.toISOString(),
			data: row,
		})),
	];
	return {
		companyId,
		accessHash: access.hash,
		inputHash: monitorHash(facts),
		facts: JSON.parse(JSON.stringify(facts)) as Array<{
			id: string;
			type: string;
			at: string;
			data: Record<string, unknown>;
		}>,
	};
}

export async function readableCustomerMonitor(
	db: Db,
	userId: string,
	now = new Date(),
) {
	const access = await customerMonitorAccess(db, userId);
	const run = await db.customerMonitorRun.findFirst({
		where: { userId, status: "COMPLETE", accessHash: access.hash },
		orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
	});
	if (!run) return { run: null, stale: false, signals: [] };
	if (now.getTime() - run.checkedAt.getTime() > 24 * 60 * 60_000)
		return { run, stale: true, signals: [] };
	const candidates = await db.customerMonitorSignal.findMany({
		where: { runId: run.id, ignoredAt: null },
		orderBy: { id: "asc" },
	});
	const valid = new Set<string>();
	for (const companyId of new Set(candidates.map((row) => row.companyId))) {
		const current = await customerMonitorFacts(db, userId, companyId, now);
		if (
			current &&
			candidates.some(
				(row) =>
					row.companyId === companyId && row.inputHash === current.inputHash,
			)
		)
			valid.add(companyId);
	}
	return {
		run,
		stale: valid.size < new Set(candidates.map((row) => row.companyId)).size,
		signals: candidates.filter((row) => valid.has(row.companyId)),
	};
}
