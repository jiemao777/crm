import { beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import type { AccessGrant } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { HttpException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ContactsService } from "../src/contacts/contacts.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const prefix = `fact-decision-${randomUUID()}`;
const actor = `${prefix}-actor`;
const other = `${prefix}-other`;
const role = `${prefix}-role`;
const access = new AccessService(db);
const service = new ContactsService(
	accessDatabase(db),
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
let sequence = 0;

async function decide(factId: string, decision: "accept" | "dismiss") {
	const context = await access.requestContext(
		actor,
		"contacts.decideFact",
		true,
	);
	const work = () => service.decideFact({ factId, decision }, actor);
	return context ? withAccess(context, work) : work();
}

async function outcome(run: () => Promise<unknown>) {
	try {
		await run();
		return "ok";
	} catch (error) {
		return error instanceof HttpException ? error.getStatus() : String(error);
	}
}

async function contactWithFacts(values: string[], field = "title") {
	sequence++;
	const companyId = `${prefix}-company-${sequence}`;
	const contactId = `${prefix}-contact-${sequence}`;
	await db.company.create({
		data: { id: companyId, name: companyId, ownerId: actor },
	});
	await db.contact.create({
		data: {
			id: contactId,
			firstName: "Fact",
			title: "Original",
			companyId,
			ownerId: actor,
		},
	});
	const factIds: string[] = [];
	for (const value of values) {
		const fact = await db.contactFact.create({
			data: {
				contactId,
				field,
				value,
				score: 0.6,
				band: "PROBABLE",
				evidence: [],
				method: "fixture",
			},
		});
		factIds.push(fact.id);
	}
	return { companyId, contactId, factIds };
}

beforeAll(async () => {
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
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
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		update: { enabled: true },
		create: { id: WORKSPACE_ID, enabled: true },
	});
	await db.accessRole.create({
		data: { id: role, name: prefix, grants: grants(["read", "update"]) },
	});
	await db.accessMember.create({
		data: { userId: actor, roleIds: [role], teamIds: [] },
	});
});

describe("deciding an Agent suggestion on a contact", () => {
	it("applies an accepted suggestion and records who decided", async () => {
		const { contactId, factIds } = await contactWithFacts(["Buyer"]);
		expect(await outcome(() => decide(factIds[0] as string, "accept"))).toBe(
			"ok",
		);
		expect(
			await db.contact.findUnique({
				where: { id: contactId },
				select: { title: true },
			}),
		).toEqual({ title: "Buyer" });
		expect(
			await db.contactFact.findUnique({
				where: { id: factIds[0] },
				select: { status: true, decidedById: true },
			}),
		).toEqual({ status: "APPLIED", decidedById: actor });
		expect(await outcome(() => decide(factIds[0] as string, "dismiss"))).toBe(
			409,
		);
	});

	it("settles one suggestion once when accept and dismiss race", async () => {
		for (let round = 0; round < 5; round++) {
			const { contactId, factIds } = await contactWithFacts(["Racer"]);
			const factId = factIds[0] as string;
			const results = await Promise.all([
				outcome(() => decide(factId, "accept")),
				outcome(() => decide(factId, "dismiss")),
			]);
			expect(results.filter((result) => result === "ok").length).toBe(1);
			expect(results.filter((result) => result === 409).length).toBe(1);
			const fact = await db.contactFact.findUniqueOrThrow({
				where: { id: factId },
				select: { status: true },
			});
			const contact = await db.contact.findUniqueOrThrow({
				where: { id: contactId },
				select: { title: true },
			});
			expect(contact.title).toBe(
				fact.status === "APPLIED" ? "Racer" : "Original",
			);
		}
	});

	it("leaves one applied value when two suggestions for a field are accepted together", async () => {
		for (let round = 0; round < 5; round++) {
			const { contactId, factIds } = await contactWithFacts([
				"First",
				"Second",
			]);
			const results = await Promise.all(
				factIds.map((factId) => outcome(() => decide(factId, "accept"))),
			);
			expect(results.every((result) => result === "ok")).toBe(true);
			const applied = await db.contactFact.findMany({
				where: { contactId, status: "APPLIED" },
				select: { value: true },
			});
			expect(applied.length).toBe(1);
			const contact = await db.contact.findUniqueOrThrow({
				where: { id: contactId },
				select: { title: true },
			});
			const appliedFact = applied[0];
			if (!appliedFact) throw new Error("Expected one applied suggestion");
			expect(contact.title).toBe(appliedFact.value);
		}
	});

	it("refuses a suggestion whose record holds mail the reader cannot see", async () => {
		const { companyId, contactId, factIds } = await contactWithFacts([
			"From private mail",
		]);
		const now = new Date();
		await db.emailThread.create({
			data: {
				rootMessageId: `${prefix}-private`,
				companyId,
				firstMessageAt: now,
				lastMessageAt: now,
				messages: {
					create: {
						rfcMessageId: `${prefix}-private-message`,
						syncedByUserId: other,
						direction: "INBOUND",
						fromEmail: "buyer@example.test",
						recipients: [],
						sentAt: now,
						syncs: { create: { userId: other, source: "fixture" } },
					},
				},
			},
		});
		const result = await outcome(() => decide(factIds[0] as string, "accept"));
		expect(result).toBe(404);
		expect(
			await db.contactFact.findUniqueOrThrow({
				where: { id: factIds[0] },
				select: { status: true },
			}),
		).toEqual({ status: "PROPOSED" });
		expect(
			await db.contact.findUniqueOrThrow({
				where: { id: contactId },
				select: { title: true },
			}),
		).toEqual({ title: "Original" });
	});

	it("refuses when update access is revoked after the request began", async () => {
		const { contactId, factIds } = await contactWithFacts(["Late"]);
		const context = await access.requestContext(
			actor,
			"contacts.decideFact",
			true,
		);
		await db.accessRole.update({
			where: { id: role },
			data: { grants: grants(["read"]) },
		});
		try {
			const run = () =>
				service.decideFact(
					{ factId: factIds[0] as string, decision: "accept" },
					actor,
				);
			const result = await outcome(() =>
				context ? withAccess(context, run) : run(),
			);
			expect(result).toBe(403);
		} finally {
			await db.accessRole.update({
				where: { id: role },
				data: { grants: grants(["read", "update"]) },
			});
		}
		expect(
			await db.contact.findUniqueOrThrow({
				where: { id: contactId },
				select: { title: true },
			}),
		).toEqual({ title: "Original" });
	});
});
