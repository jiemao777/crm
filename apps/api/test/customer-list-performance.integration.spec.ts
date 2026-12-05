import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { companyListInput } from "../src/companies/companies.contracts";
import { CompaniesService } from "../src/companies/companies.service";
import { customerLatestActivities } from "../src/companies/customer-latest-activity";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

test("customer contact counts preserve scoped results above and below the candidate bound", async () => {
	requireOwnedMailDatabase();
	const actor = "performance-reader";
	const other = "performance-other";
	try {
		await db.organization.upsert({
			where: { id: WORKSPACE_ID },
			create: {
				id: WORKSPACE_ID,
				name: "Performance",
				slug: "performance",
				createdAt: new Date(),
			},
			update: {},
		});
		for (const id of [actor, other]) {
			await db.user.create({
				data: { id, name: id, email: `${id}@example.test` },
			});
			await db.member.create({
				data: {
					id,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			});
		}
		await db.accessPolicy.upsert({
			where: { id: WORKSPACE_ID },
			create: { id: WORKSPACE_ID, enabled: true },
			update: { enabled: true },
		});
		await db.accessRole.create({
			data: {
				id: actor,
				name: actor,
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "read", scope: "own" },
					{ resource: "mail", action: "read", scope: "own" },
				],
			},
		});
		await db.accessMember.create({ data: { userId: actor, roleIds: [actor] } });
		const large = Array.from({ length: 1001 }, (_, i) => ({
			id: `performance-large-${i}`,
			name: `performance-large-${i}`,
			ownerId: actor,
		}));
		await db.company.createMany({
			data: [
				...large,
				{
					id: "performance-small-recent",
					name: "performance-small-recent",
					ownerId: actor,
				},
				{
					id: "performance-small-old",
					name: "performance-small-old",
					ownerId: actor,
				},
				{
					id: "performance-small-hidden",
					name: "performance-small-hidden",
					ownerId: other,
				},
			],
		});
		const now = new Date();
		await db.activity.createMany({
			data: [
				...large.map(({ id }) => ({
					companyId: id,
					type: "CALL" as const,
					createdById: actor,
					occurredAt: now,
				})),
				{
					companyId: "performance-small-recent",
					type: "CALL",
					createdById: actor,
					occurredAt: now,
				},
				{
					companyId: "performance-small-old",
					type: "CALL",
					createdById: actor,
					occurredAt: new Date(now.getTime() - 10 * 86_400_000),
				},
				{
					companyId: "performance-small-hidden",
					type: "CALL",
					createdById: other,
					occurredAt: now,
				},
			],
		});
		const access = new AccessService(db);
		const service = new CompaniesService(
			accessDatabase(db),
			{} as never,
			{ queuedCompanies: async () => new Set<string>() } as never,
			{} as never,
			{} as never,
			{} as never,
		);
		for (const [q, total, contacted] of [
			["performance-small", 2, 1],
			["performance-large", 1001, 1001],
			["performance-missing", 0, 0],
		] as const) {
			const context = await access.requestContext(
				actor,
				"companies.list",
				false,
			);
			if (!context) throw new Error("Access context required");
			const result = await withAccess(context, () =>
				service.list(
					companyListInput.parse({ q, scope: "all", pageSize: 1 }),
					actor,
				),
			);
			expect(result.total).toBe(total);
			expect(result.facetCounts.contactWindow?.last7days).toBe(contacted);
			expect(result.rows.every((row) => row.owner?.id === actor)).toBe(true);
		}
		const threads = Array.from({ length: 2001 }, (_, i) => ({
			id: `performance-thread-${String(i).padStart(4, "0")}`,
			companyId: "performance-small-old",
			rootMessageId: `performance-${i}@example.test`,
			firstMessageAt: now,
			lastMessageAt: now,
		}));
		await db.emailThread.createMany({ data: threads });
		await db.emailMessage.createMany({
			data: threads.map((thread, i) => ({
				id: `performance-message-${i}`,
				threadId: thread.id,
				rfcMessageId: thread.rootMessageId,
				syncedByUserId: actor,
				direction: "INBOUND" as const,
				fromEmail: "customer@example.test",
				recipients: [],
				subject: `Visible ${i}`,
				sentAt: new Date(now.getTime() + i),
			})),
		});
		await db.emailMessage.create({
			data: {
				id: "performance-hidden-message",
				threadId: threads[2000]!.id,
				rfcMessageId: "performance-hidden@example.test",
				syncedByUserId: other,
				direction: "INBOUND",
				fromEmail: "private@example.test",
				recipients: [],
				subject: "Unreadable latest mail",
				sentAt: new Date(now.getTime() + 3000),
			},
		});
		const context = await access.requestContext(actor, "companies.list", false);
		if (!context) throw new Error("Access context required");
		const latest = await withAccess(context, () =>
			customerLatestActivities(
				accessDatabase(db),
				["performance-small-old"],
				actor,
			),
		);
		expect(latest.get("performance-small-old")?.text).toBe("Visible 2000");
	} finally {
		await db.$disconnect();
	}
}, 60000);
