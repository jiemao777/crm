import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { customerLatestActivities } from "../src/companies/customer-latest-activity";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

test("latest customer activity enforces message visibility, settings and role permissions with fixed query counts", async () => {
	requireOwnedMailDatabase();
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { PrismaPg } = require("@prisma/adapter-pg");
	const log: Prisma.LogDefinition[] = [{ level: "query", emit: "event" }];
	const db = new PrismaClient({
		adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
		log,
	});
	let queries = 0;
	db.$on("query", () => queries++);
	try {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned latest activity",
				slug: "owned-latest",
				createdAt: new Date(),
			},
		});
		for (const id of ["alice", "bob", "reader"]) {
			await db.user.create({
				data: { id, name: id, email: `${id}@latest.test` },
			});
			await db.member.create({
				data: {
					id,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: id === "alice" ? "owner" : "member",
					createdAt: new Date(),
				},
			});
		}
		await db.company.createMany({
			data: Array.from({ length: 100 }, (_, i) => ({
				id: `company-${i}`,
				name: `Company ${i}`,
				ownerId: "alice",
			})),
		});
		await db.company.create({
			data: {
				id: "public",
				name: "Public",
				poolState: "PUBLIC",
				ownerId: null,
				poolEnteredAt: new Date(),
			},
		});
		const noteAt = new Date("2026-01-01T12:00:00Z");
		await db.activity.createMany({
			data: [
				{
					id: "dated-note",
					companyId: "company-0",
					type: "NOTE",
					createdById: "alice",
					body: "Visible follow-up",
					occurredAt: noteAt,
					createdAt: new Date("2026-06-01"),
				},
				{
					id: "undated-note",
					companyId: "company-1",
					type: "NOTE",
					createdById: "alice",
					body: "Undated follow-up",
					createdAt: noteAt,
				},
				{
					id: "public-note",
					companyId: "public",
					type: "NOTE",
					createdById: "alice",
					body: "Private pool activity",
					occurredAt: noteAt,
				},
			],
		});
		const thread = async (id: string, companyId: string) =>
			db.emailThread.create({
				data: {
					id,
					companyId,
					subject: "CACHED PRIVATE SUBJECT",
					rootMessageId: `${id}@latest.test`,
					firstMessageAt: noteAt,
					lastMessageAt: new Date("2026-12-31"),
					messageCount: 999,
				},
			});
		const message = async (
			id: string,
			threadId: string,
			owner: string,
			at: string,
			subject: string,
			direction: "INBOUND" | "OUTBOUND" = "INBOUND",
		) =>
			db.emailMessage.create({
				data: {
					id,
					threadId,
					rfcMessageId: `${id}@latest.test`,
					syncedByUserId: owner,
					direction: "INBOUND",
					fromEmail: "customer@latest.test",
					recipients: [],
					subject,
					snippet: "Fallback snippet",
					sentAt: new Date(at),
					syncs: { create: { userId: owner, source: "gmail", direction } },
				},
			});
		await thread("mixed", "company-0");
		await message(
			"alice-mail",
			"mixed",
			"alice",
			"2026-02-01T12:00:00Z",
			"Readable inbound",
		);
		await message(
			"bob-private",
			"mixed",
			"bob",
			"2026-03-01T12:00:00Z",
			"BOB PRIVATE",
		);
		await thread("outbound", "company-2");
		await message(
			"sent",
			"outbound",
			"alice",
			"2026-02-01T12:00:00Z",
			"Readable outbound",
			"OUTBOUND",
		);
		await thread("pool-thread", "public");
		await message(
			"pool-mail",
			"pool-thread",
			"alice",
			"2026-02-01T12:00:00Z",
			"POOL PRIVATE",
		);
		await thread("fallback", "company-4");
		await message(
			"blank-subject",
			"fallback",
			"alice",
			"2026-02-01T12:00:00Z",
			"",
		);
		const read = (ids: string[], actor = "alice") =>
			customerLatestActivities(db, ids, actor);
		let rows = await read([
			"company-0",
			"company-1",
			"company-2",
			"company-3",
			"company-4",
			"public",
		]);
		expect(rows.get("company-0")?.text).toBe("Readable inbound");
		expect(rows.get("company-0")?.at).toBe("2026-02-01T12:00:00.000Z");
		expect(rows.get("company-1")?.kind).toBe("note");
		expect(rows.get("company-2")?.kind).toBe("mail-out");
		expect(rows.get("company-3")).toBeUndefined();
		expect(rows.get("company-4")?.text).toBe("Fallback snippet");
		expect(rows.get("public")).toBeUndefined();
		expect(JSON.stringify([...rows])).not.toContain("BOB PRIVATE");
		expect(JSON.stringify([...rows])).not.toContain("CACHED PRIVATE");
		expect((await read(["company-0"], "bob")).get("company-0")?.text).toBe(
			"Visible follow-up",
		);
		await db.mailboxShare.create({
			data: { ownerId: "bob", recipientId: "alice" },
		});
		expect((await read(["company-0"])).get("company-0")?.text).toBe(
			"Readable inbound",
		);
		await db.customerFollower.create({
			data: { companyId: "company-0", userId: "bob" },
		});
		await message(
			"bob-unfollowed-mail",
			"outbound",
			"bob",
			"2026-04-01T12:00:00Z",
			"BOB UNFOLLOWED",
		);
		const grouped = await read(["company-0", "company-2"]);
		expect(grouped.get("company-0")?.text).toBe("BOB PRIVATE");
		expect(grouped.get("company-2")?.text).toBe("Readable outbound");
		expect((await read(["company-0"], "bob")).get("company-0")?.text).toBe(
			"BOB PRIVATE",
		);
		await db.customerFollower.deleteMany({ where: { companyId: "company-0" } });
		await db.customerActivitySettings.create({
			data: { id: WORKSPACE_ID, nonFollowerMail: true, updatedById: "alice" },
		});
		expect((await read(["company-0"])).get("company-0")?.text).toBe(
			"BOB PRIVATE",
		);
		await db.mailboxShare.deleteMany();
		expect((await read(["company-0"])).get("company-0")?.text).toBe(
			"Readable inbound",
		);
		expect((await read(["company-0"], "bob")).get("company-0")?.text).toBe(
			"BOB PRIVATE",
		);
		expect((await read(["public"])).size).toBe(0);
		await db.emailMessage.update({
			where: { id: "alice-mail" },
			data: { deletedAt: new Date() },
		});
		expect((await read(["company-0"])).get("company-0")?.text).toBe(
			"Visible follow-up",
		);
		await db.emailMessage.update({
			where: { id: "alice-mail" },
			data: { deletedAt: null },
		});
		await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
		await db.accessRole.create({
			data: {
				id: "reader-role",
				name: "Reader",
				grants: [{ resource: "company", action: "read", scope: "all" }],
			},
		});
		await db.accessMember.create({
			data: { userId: "reader", roleIds: ["reader-role"] },
		});
		expect((await read(["company-0"], "reader")).size).toBe(0);
		await db.accessRole.update({
			where: { id: "reader-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "followup", action: "read", scope: "all" },
				],
			},
		});
		expect((await read(["company-0"], "reader")).get("company-0")?.text).toBe(
			"Visible follow-up",
		);
		const scopedRead = async () => {
			const context = await new AccessService(db).requestContext(
				"reader",
				"companies.list",
				false,
			);
			if (!context) throw new Error("Access context expected");
			return withAccess(context, () =>
				customerLatestActivities(accessDatabase(db), ["company-0"], "reader"),
			);
		};
		expect((await scopedRead()).get("company-0")?.text).toBe(
			"Visible follow-up",
		);
		await db.accessRole.update({
			where: { id: "reader-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "followup", action: "read", scope: "own" },
				],
			},
		});
		expect((await scopedRead()).size).toBe(0);
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: false },
		});
		queries = 0;
		await read(["company-0"]);
		const singleQueries = queries;
		queries = 0;
		rows = await read(Array.from({ length: 100 }, (_, i) => `company-${i}`));
		const pageQueries = queries;
		expect(pageQueries).toBe(singleQueries);
		expect(pageQueries).toBeLessThan(30);
		expect(rows.get("company-0")?.text).toBe("Readable inbound");
		console.info(
			JSON.stringify({ singleQueries, pageQueries, companies: 100 }),
		);
	} finally {
		await db.$disconnect();
	}
}, 60000);
