import { beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import type { AccessGrant } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { contactListInput } from "../src/contacts/contacts.contracts";
import { ContactsService } from "../src/contacts/contacts.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const prefix = `contacts-independent-${randomUUID()}`;
const actor = `${prefix}-actor`;
const other = `${prefix}-other`;
const role = `${prefix}-role`;
const guarded = accessDatabase(db);
const access = new AccessService(db);
const service = new ContactsService(
	guarded,
	null as never,
	{ contactCreated: async () => undefined } as never,
	{ isQueued: async () => false } as never,
	new ActivityStampService(db),
);
const grants = (actions: string[]): AccessGrant[] =>
	actions.map((action) => ({
		resource: "contact",
		action: action as AccessGrant["action"],
		scope: "own",
	}));
async function rights(actions: string[]) {
	await db.accessRole.update({
		where: { id: role },
		data: { grants: grants(actions) },
	});
}
async function run<T>(path: string, mutation: boolean, work: () => Promise<T>) {
	const context = await access.requestContext(actor, path, mutation);
	return context ? withAccess(context, work) : work();
}
const list = (input: Record<string, unknown> = {}) =>
	run("contacts.list", false, () =>
		service.list(contactListInput.parse(input)),
	);

beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: prefix,
			slug: prefix,
			createdAt: new Date(),
		},
	});
	await db.user.createMany({
		data: [actor, other].map((id) => ({
			id,
			name: id,
			email: `${id}@example.test`,
		})),
	});
	await db.member.createMany({
		data: [actor, other].map((userId) => ({
			id: `${userId}-member`,
			organizationId: WORKSPACE_ID,
			userId,
			role: "member",
			createdAt: new Date(),
		})),
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: role,
			name: prefix,
			grants: grants(["read", "create", "update", "delete"]),
		},
	});
	await db.accessMember.create({ data: { userId: actor, roleIds: [role] } });
	await db.contact.createMany({
		data: Array.from({ length: 27 }, (_, index) => ({
			id: `${prefix}-${index}`,
			firstName: `Page ${String(index).padStart(2, "0")}`,
			nickname: `Isolated ${String(index).padStart(2, "0")}`,
			email: `page${index}@example.test`,
			ownerId: actor,
			createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)),
		})),
	});
	await db.contact.create({
		data: {
			id: `${prefix}-foreign`,
			firstName: "Private foreign",
			email: "foreign@example.test",
			ownerId: other,
		},
	});
});

describe("independent contacts with current access and real persistence", () => {
	it("searches without leaking other owners, and pages cover all results once", async () => {
		const input = {
			q: "isOLated",
			sort: "createdAt",
			dir: "asc",
			pageSize: 10,
		};
		const pages = await Promise.all(
			[1, 2, 3, 4].map((page) => list({ ...input, page })),
		);
		expect(pages.map((page) => page.rows.length)).toEqual([10, 10, 7, 0]);
		expect(pages.every((page) => page.total === 27)).toBe(true);
		const ids = pages.flatMap((page) => page.rows.map((row) => row.id));
		expect(new Set(ids).size).toBe(27);
		expect(ids).toEqual(
			Array.from({ length: 27 }, (_, index) => `${prefix}-${index}`),
		);
		expect(
			(await list({ q: "PAGE19@EXAMPLE.TEST" })).rows.map((row) => row.id),
		).toEqual([`${prefix}-19`]);
		expect((await list({ q: "not-present" })).total).toBe(0);
		expect((await list({ q: "foreign" })).rows).toEqual([]);
		const facets = (await list()).facetCounts;
		expect(facets.owner?.[actor]).toBe(27);
		expect(facets.owner?.[other]).toBeUndefined();
	});
	it("saves ordinary fields and reads them back through fresh detail and list requests", async () => {
		const id = `${prefix}-0`;
		await run("contacts.update", true, () =>
			service.update(
				id,
				{
					title: "Saved isolated title",
					phone: " 12345 ",
					notes: " saved note ",
				},
				actor,
			),
		);
		const detail = await run("contacts.byId", false, () =>
			service.byId(id, actor),
		);
		expect(detail.title).toBe("Saved isolated title");
		expect(detail.phone).toBe("12345");
		expect(detail.notes).toBe("saved note");
		expect((await list({ q: "page0@example.test" })).rows[0]?.title).toBe(
			"Saved isolated title",
		);
		expect((await db.contact.findUniqueOrThrow({ where: { id } })).title).toBe(
			"Saved isolated title",
		);
	});
	it("rejects writes after revocation, including an update with a stale request context", async () => {
		const id = `${prefix}-1`;
		const stale = await access.requestContext(actor, "contacts.update", true);
		expect(stale).not.toBeNull();
		await rights(["read"]);
		await expect(
			run("contacts.update", true, () =>
				service.update(id, { title: "denied" }, actor),
			),
		).rejects.toThrow();
		if (!stale) throw Error("Missing context");
		await expect(
			withAccess(stale, () =>
				service.update(id, { title: "stale denied" }, actor),
			),
		).rejects.toThrow();
		await expect(
			run("contacts.delete", true, () => service.delete(id, actor)),
		).rejects.toThrow();
		expect(
			(await db.contact.findUniqueOrThrow({ where: { id } })).title,
		).toBeNull();
		await rights([]);
		await expect(list()).rejects.toThrow();
		await expect(
			run("contacts.byId", false, () => service.byId(id, actor)),
		).rejects.toThrow();
		await rights(["read", "update", "delete"]);
		expect((await list({ q: "page1@example.test" })).total).toBe(1);
	});
	it("rejects a previously authorized deletion after its delete grant is revoked", async () => {
		const id = `${prefix}-2`;
		const stale = await access.requestContext(actor, "contacts.delete", true);
		if (!stale) throw Error("Missing deletion context");
		await rights(["read", "update"]);
		try {
			await expect(
				withAccess(stale, () => service.delete(id, actor)),
			).rejects.toThrow();
			expect(await db.contact.findUnique({ where: { id } })).not.toBeNull();
			expect(
				await db.suppressedContact.findUnique({
					where: { email: "page2@example.test" },
				}),
			).toBeNull();
		} finally {
			await rights(["read", "update", "delete"]);
		}
	});
	it("rejects a foreign contact and a stale delete request from a disabled account", async () => {
		const id = `${prefix}-3`;
		await expect(
			run("contacts.byId", false, () =>
				service.byId(`${prefix}-foreign`, actor),
			),
		).rejects.toThrow();
		await expect(
			run("contacts.delete", true, () =>
				service.delete(`${prefix}-foreign`, actor),
			),
		).rejects.toThrow();
		expect(
			await db.contact.findUnique({ where: { id: `${prefix}-foreign` } }),
		).not.toBeNull();
		const stale = await access.requestContext(actor, "contacts.delete", true);
		if (!stale) throw Error("Missing deletion context");
		await db.user.update({
			where: { id: actor },
			data: { disabledAt: new Date() },
		});
		try {
			await expect(
				withAccess(stale, () => service.delete(id, actor)),
			).rejects.toThrow("该账号已停用");
			expect(await db.contact.findUnique({ where: { id } })).not.toBeNull();
		} finally {
			await db.user.update({
				where: { id: actor },
				data: { disabledAt: null },
			});
		}
	});
	it("deletes owned associations, preserves company/mail/calendar, and suppresses re-intake", async () => {
		const contactId = `${prefix}-26`;
		const company = await db.company.create({
			data: { name: "Delete association company", ownerId: actor },
		});
		await db.contact.update({
			where: { id: contactId },
			data: { companyId: company.id },
		});
		await db.company.update({
			where: { id: company.id },
			data: { primaryContactId: contactId },
		});
		await db.accessRole.update({
			where: { id: role },
			data: {
				grants: [
					...grants(["read", "update", "delete"]),
					{ resource: "company", action: "read", scope: "own" },
				],
			},
		});
		const deal = await db.deal.create({
			data: { name: "Retained inquiry", companyId: company.id, ownerId: actor },
		});
		await db.dealContact.create({ data: { dealId: deal.id, contactId } });
		await db.activity.create({
			data: {
				type: "NOTE",
				body: "Contact-only activity",
				contactId,
				companyId: company.id,
				createdById: actor,
			},
		});
		await db.agentTask.create({
			data: {
				kind: "RESEARCH_CONTACT",
				reason: "Isolated deletion fixture",
				contactId,
				userId: actor,
				dueAt: new Date(),
			},
		});
		await db.agentEvent.create({
			data: {
				id: `${prefix}-event`,
				sessionId: prefix,
				contactId,
				type: "fixture",
				data: {},
				emittedAt: new Date(),
			},
		});
		await db.contactFact.create({
			data: {
				contactId,
				field: "title",
				value: "Fixture",
				score: 1,
				band: "VERIFIED",
				evidence: [],
				method: "fixture",
			},
		});
		const event = await db.calendarEvent.create({
			data: {
				iCalUid: prefix,
				originalStartTime: new Date(),
				startsAt: new Date(),
				endsAt: new Date(),
				status: "confirmed",
				contactId,
				companyId: company.id,
			},
		});
		await db.calendarAttendee.create({
			data: { eventId: event.id, email: "page26@example.test", contactId },
		});
		await db.contactBrief.create({
			data: {
				contactId,
				narrative: "Isolated fixture",
				sections: {},
				score: 1,
			},
		});
		await db.agentConversation.create({
			data: {
				userId: actor,
				sessionId: prefix,
				contactId,
				companyId: company.id,
			},
		});
		const history = await db.customerHistoryEvent.create({
			data: {
				companyId: company.id,
				actorId: actor,
				actorName: "Fixture actor",
				kind: "CONTACT_CREATE",
				contactId,
				changes: [{ field: "firstName", before: null, after: "Fixture" }],
			},
		});
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: prefix,
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				subject: "Retained mail",
				contactId,
				companyId: company.id,
			},
		});
		const message = await db.emailMessage.create({
			data: {
				threadId: thread.id,
				rfcMessageId: `${prefix}@example.test`,
				direction: "INBOUND",
				fromEmail: "page26@example.test",
				recipients: [],
				sentAt: new Date(),
				body: "Isolated retained mail",
			},
		});
		await run("contacts.delete", true, () => service.delete(contactId, actor));
		expect(
			await db.contact.findUnique({ where: { id: contactId } }),
		).toBeNull();
		expect(await db.dealContact.count({ where: { contactId } })).toBe(0);
		expect(await db.activity.count({ where: { contactId } })).toBe(0);
		expect(await db.agentTask.count({ where: { contactId } })).toBe(0);
		expect(await db.agentEvent.count({ where: { contactId } })).toBe(0);
		expect(await db.contactFact.count({ where: { contactId } })).toBe(0);
		expect(await db.contactBrief.count({ where: { contactId } })).toBe(0);
		expect(await db.agentConversation.count({ where: { contactId } })).toBe(0);
		expect(
			(
				await db.customerHistoryEvent.findUniqueOrThrow({
					where: { id: history.id },
				})
			).contactId,
		).toBe(contactId);
		expect(
			(await db.emailMessage.findUniqueOrThrow({ where: { id: message.id } }))
				.body,
		).toBe("Isolated retained mail");
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: company.id } }))
				.primaryContactId,
		).toBeNull();
		expect(await db.deal.findUnique({ where: { id: deal.id } })).not.toBeNull();
		expect(
			(await db.emailThread.findUniqueOrThrow({ where: { id: thread.id } }))
				.contactId,
		).toBeNull();
		expect(
			(await db.calendarEvent.findUniqueOrThrow({ where: { id: event.id } }))
				.contactId,
		).toBeNull();
		expect(
			(
				await db.calendarAttendee.findFirstOrThrow({
					where: { eventId: event.id },
				})
			).contactId,
		).toBeNull();
		expect(
			await db.suppressedContact.findUnique({
				where: { email: "page26@example.test" },
			}),
		).not.toBeNull();
		await expect(
			run("contacts.byId", false, () => service.byId(contactId, actor)),
		).rejects.toThrow();
		expect((await list({ q: "page26@example.test" })).total).toBe(0);
	});
});
