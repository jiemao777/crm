import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CompaniesService } from "../src/companies/companies.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("merge preserves populated mail resources and rolls back late audit failure", async () => {
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { PrismaPg } = require("@prisma/adapter-pg");
	const raw = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }),
		log: [] as Prisma.LogDefinition[],
	});
	const db = accessDatabase(raw);
	const companies = new CompaniesService(
		db,
		{ companyCreated: async () => {}, contactCreated: async () => {} } as never,
		{} as never,
		{ backfill: async () => {} } as never,
		{} as never,
		{} as never,
	);
	try {
		await raw.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned merge relations",
				slug: "owned-merge-relations",
				createdAt: new Date(),
			},
		});
		await raw.user.createMany({
			data: ["writer", "mail-owner"].map((id) => ({
				id,
				name: id,
				email: `${id}@example.test`,
			})),
		});
		await raw.member.createMany({
			data: ["writer", "mail-owner"].map((id) => ({
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			})),
		});
		await raw.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await raw.accessRole.create({
			data: {
				id: "merge-role",
				name: "Read and merge only",
				grants: ["read", "merge"].map((action) => ({
					resource: "company",
					action,
					scope: "own",
				})),
			},
		});
		await raw.accessMember.create({
			data: { userId: "writer", roleIds: ["merge-role"] },
		});
		const keep = await raw.company.create({
			data: { name: "Keep", ownerId: "writer", customerType: "CUSTOMER" },
		});
		const source = await raw.company.create({
			data: { name: "Source", ownerId: "writer", customerType: "CUSTOMER" },
		});
		const now = new Date("2026-10-12T12:00:00Z");
		const contact = await raw.contact.create({
			data: {
				firstName: "Related",
				lastName: "Contact",
				companyId: source.id,
				email: "buyer@example.test",
			},
		});
		const thread = await raw.emailThread.create({
			data: {
				companyId: source.id,
				contactId: contact.id,
				rootMessageId: "owned-root",
				firstMessageAt: now,
				lastMessageAt: now,
				messageCount: 2,
			},
		});
		const incoming = await raw.emailMessage.create({
			data: {
				threadId: thread.id,
				rfcMessageId: "owned-in",
				direction: "INBOUND",
				fromEmail: "buyer@example.test",
				recipients: { to: ["mail-owner@example.test"] },
				body: "Frozen inbound",
				sentAt: now,
				syncedByUserId: "mail-owner",
			},
		});
		const reply = await raw.emailMessage.create({
			data: {
				threadId: thread.id,
				rfcMessageId: "owned-reply",
				direction: "OUTBOUND",
				fromEmail: "mail-owner@example.test",
				recipients: { to: ["buyer@example.test"] },
				body: "Frozen reply",
				sentAt: now,
				replyParentId: incoming.id,
				syncedByUserId: "mail-owner",
			},
		});
		await raw.emailAttachment.create({
			data: {
				messageId: incoming.id,
				filename: "owned.txt",
				mimeType: "text/plain",
				content: Buffer.from("owned attachment"),
				size: 16,
			},
		});
		await raw.emailMessageSync.createMany({
			data: [incoming, reply].map((message) => ({
				messageId: message.id,
				userId: "mail-owner",
				source: "fixture",
				inbox: message.id === incoming.id,
			})),
		});
		const calendar = await raw.calendarEvent.create({
			data: {
				companyId: source.id,
				contactId: contact.id,
				iCalUid: "owned-calendar",
				originalStartTime: now,
				startsAt: now,
				endsAt: new Date(now.getTime() + 3600000),
				status: "confirmed",
				syncedByUserId: "mail-owner",
			},
		});
		await raw.calendarEventSync.create({
			data: { eventId: calendar.id, userId: "mail-owner" },
		});
		await raw.calendarAttendee.create({
			data: {
				eventId: calendar.id,
				email: "buyer@example.test",
				contactId: contact.id,
			},
		});
		const conversation = await raw.agentConversation.create({
			data: {
				companyId: source.id,
				contactId: contact.id,
				userId: "mail-owner",
				sessionId: "owned-session",
				title: "Preserved",
				messageCount: 3,
			},
		});
		const task = await raw.agentTask.create({
			data: {
				companyId: source.id,
				contactId: contact.id,
				emailThreadId: thread.id,
				calendarEventId: calendar.id,
				userId: "mail-owner",
				kind: "fixture",
				reason: "No execution",
				dueAt: now,
			},
		});
		const snapshot = async () => ({
			companies: await raw.company.findMany({ orderBy: { id: "asc" } }),
			contacts: await raw.contact.findMany({ orderBy: { id: "asc" } }),
			threads: await raw.emailThread.findMany({ orderBy: { id: "asc" } }),
			messages: await raw.emailMessage.findMany({ orderBy: { id: "asc" } }),
			attachments: await raw.emailAttachment.findMany({
				orderBy: { id: "asc" },
			}),
			syncs: await raw.emailMessageSync.findMany({ orderBy: { id: "asc" } }),
			calendar: await raw.calendarEvent.findMany({ orderBy: { id: "asc" } }),
			calendarSyncs: await raw.calendarEventSync.findMany({
				orderBy: { id: "asc" },
			}),
			attendees: await raw.calendarAttendee.findMany({
				orderBy: { id: "asc" },
			}),
			conversations: await raw.agentConversation.findMany({
				orderBy: { id: "asc" },
			}),
			tasks: await raw.agentTask.findMany({ orderBy: { id: "asc" } }),
			audits: await raw.accessAudit.findMany({ orderBy: { id: "asc" } }),
			followers: await raw.customerFollower.findMany({
				orderBy: [{ companyId: "asc" }, { userId: "asc" }],
			}),
		});
		const before = await snapshot();
		expect(
			await raw.emailMessage.count({ where: readableMailMessages("writer") }),
		).toBe(0);
		expect(
			await raw.emailMessage.count({
				where: readableMailMessages("mail-owner"),
			}),
		).toBe(2);
		const context = await new AccessService(db).requestContext(
			"writer",
			"companies.mergeBatch",
			true,
		);
		if (!context) throw Error("Merge access context required");
		const preview = await withAccess(context, () =>
			companies.mergeBatchPreview(
				{ keepId: keep.id, mergeIds: [source.id] },
				"writer",
			),
		);
		const input = {
			keepId: keep.id,
			mergeIds: [source.id],
			expected: preview.expected,
			fields: [],
		};
		await raw.$executeRawUnsafe(
			`CREATE FUNCTION reject_owned_merge_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'customer.merge' THEN RAISE EXCEPTION 'owned late audit rejection'; END IF; RETURN NEW; END $$`,
		);
		await raw.$executeRawUnsafe(
			`CREATE TRIGGER reject_owned_merge_audit BEFORE INSERT ON "accessAudit" FOR EACH ROW EXECUTE FUNCTION reject_owned_merge_audit()`,
		);
		await expect(
			withAccess(context, () => companies.mergeBatch(input, "writer")),
		).rejects.toThrow();
		expect(await snapshot()).toEqual(before);
		expect(await raw.customerHistoryEvent.count()).toBe(0);
		await raw.$executeRawUnsafe(
			`DROP TRIGGER reject_owned_merge_audit ON "accessAudit"`,
		);
		await raw.$executeRawUnsafe(`DROP FUNCTION reject_owned_merge_audit()`);
		await withAccess(context, () => companies.mergeBatch(input, "writer"));
		expect(
			await raw.customerHistoryEvent.findMany({
				select: { companyId: true, kind: true, changes: true },
			}),
		).toEqual([
			{
				companyId: keep.id,
				kind: "COMPANY_EDIT",
				changes: [
					{ field: "mergedCustomer", before: source.name, after: keep.name },
				],
			},
		]);
		const after = await snapshot();
		if (
			!before.contacts[0] ||
			!after.contacts[0] ||
			!before.threads[0] ||
			!after.threads[0] ||
			!before.calendar[0] ||
			!after.calendar[0] ||
			!before.conversations[0] ||
			!after.conversations[0] ||
			!before.tasks[0] ||
			!after.tasks[0]
		)
			throw Error("Related fixtures must survive merge");
		expect(after.companies).toHaveLength(1);
		expect(after.contacts[0]).toEqual({
			...before.contacts[0],
			companyId: keep.id,
			updatedAt: after.contacts[0]?.updatedAt,
		});
		expect(after.threads[0]).toEqual({
			...before.threads[0],
			companyId: keep.id,
			updatedAt: after.threads[0]?.updatedAt,
		});
		expect(after.messages).toEqual(before.messages);
		expect(after.attachments).toEqual(before.attachments);
		expect(after.syncs).toEqual(before.syncs);
		expect(after.calendar[0]).toEqual({
			...before.calendar[0],
			companyId: keep.id,
			updatedAt: after.calendar[0]?.updatedAt,
		});
		expect(after.calendarSyncs).toEqual(before.calendarSyncs);
		expect(after.attendees).toEqual(before.attendees);
		expect(after.conversations[0]).toEqual({
			...before.conversations[0],
			companyId: keep.id,
		});
		expect(after.tasks[0]).toEqual({ ...before.tasks[0], companyId: keep.id });
		expect(
			after.audits.filter((audit) => audit.action === "customer.merge"),
		).toHaveLength(1);
		expect(await raw.accessMailboxGrant.count()).toBe(0);
		expect(
			await raw.emailMessageSync.count({ where: { userId: "writer" } }),
		).toBe(0);
		expect(
			await raw.emailMessage.count({ where: readableMailMessages("writer") }),
		).toBe(0);
		expect(
			await raw.emailMessage.count({
				where: readableMailMessages("mail-owner"),
			}),
		).toBe(2);
		expect(after.tasks[0]?.id).toBe(task.id);
		expect(after.conversations[0]?.id).toBe(conversation.id);
	} finally {
		await raw.$disconnect();
	}
}, 30000);
