import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import type { AccessGrant } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type {
	AccessQueryInput,
	AccessQueryResult,
} from "../src/access/access-query.contracts";
import { mailFixture } from "./support/mail-fixture";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

const fixture = mailFixture();
const colleague = "wp13-colleague";
const subjectRole = "wp13-subject-role";
const accessRole: AccessGrant[] = [
	{ resource: "company", action: "read", scope: "own" },
	{ resource: "company", action: "read", scope: "managed_department_tree" },
	{ resource: "company", action: "read", scope: "shared" },
	{ resource: "company", action: "update", scope: "own" },
	{ resource: "company", action: "delete", scope: "own" },
	{ resource: "company", action: "export", scope: "own" },
	{ resource: "customer_pool", action: "read", scope: "all" },
	{ resource: "contact", action: "read", scope: "own" },
	{ resource: "contact", action: "update", scope: "own" },
	{ resource: "contact", action: "export", scope: "own" },
	{ resource: "mail", action: "read", scope: "own" },
	{ resource: "mail", action: "update", scope: "own" },
	{ resource: "mail", action: "delete", scope: "own" },
	{ resource: "mail", action: "export", scope: "own" },
	{ resource: "mail", action: "download", scope: "own" },
];
let admin: string;
let subject: string;

beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Permission query",
			slug: WORKSPACE_ID,
			createdAt: new Date(),
		},
	});
	await fixture.start();
	const [actor, target] = fixture.current.actors;
	if (!actor || !target) throw new Error("Missing authenticated fixtures");
	admin = actor;
	subject = target;
	await db.member.update({
		where: {
			organizationId_userId: { organizationId: WORKSPACE_ID, userId: admin },
		},
		data: { role: "admin" },
	});
	await db.member.update({
		where: {
			organizationId_userId: { organizationId: WORKSPACE_ID, userId: subject },
		},
		data: { role: "member" },
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: { id: subjectRole, name: subjectRole, grants: accessRole },
	});
	await db.accessTeam.createMany({
		data: [
			{ id: "wp13-sales", name: "Sales" },
			{ id: "wp13-east", name: "East", parentId: "wp13-sales" },
		],
	});
	await db.user.create({
		data: {
			id: colleague,
			name: "WP13 Colleague",
			email: "wp13-colleague@example.test",
		},
	});
	await db.member.create({
		data: {
			id: "wp13-colleague-membership",
			userId: colleague,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessMember.createMany({
		data: [
			{
				userId: subject,
				roleIds: [subjectRole],
				teamIds: ["wp13-sales"],
				managedTeamIds: ["wp13-sales"],
			},
			{ userId: colleague, teamIds: ["wp13-east"] },
		],
	});
}, 35000);

afterAll(() => fixture.stop());

async function inspect(
	object: AccessQueryInput["object"],
	recordId: string,
	userId = subject,
) {
	const result = await fixture.rpc<AccessQueryResult>("accessQuery.check", {
		object,
		userId,
		recordId,
	});
	expect(result.status).toBe(200);
	return result.data;
}

async function changeGrants(additional: AccessGrant[] = []) {
	await db.accessRole.update({
		where: { id: subjectRole },
		data: { grants: [...accessRole, ...additional] },
	});
}

test("the directory and diagnostics require an administrator and reject users outside this workspace", async () => {
	for (const [procedure, input] of [
		["members", { q: "" }],
		["records", { object: "company" }],
		["check", { object: "company", userId: subject, recordId: "inert" }],
	] as const) {
		expect(
			(await fixture.rpc(`accessQuery.${procedure}`, input, false, 1)).status,
		).toBe(403);
		expect(
			(await fetch(`${fixture.current.url}/api/trpc/accessQuery.${procedure}`))
				.status,
		).toBe(401);
	}
	const outsider = await db.user.create({
		data: {
			id: "wp13-outsider",
			name: "External actor",
			email: "wp13-outsider@example.test",
		},
	});
	expect(
		(await fixture.rpc("accessQuery.members", { q: outsider.email })).data,
	).toEqual([]);
	expect(
		(
			await fixture.rpc("accessQuery.check", {
				object: "company",
				userId: outsider.id,
				recordId: "inert",
			})
		).status,
	).toBe(404);
});

test("owner, follower, managed department, shared records and role scope match company byId", async () => {
	await db.company.createMany({
		data: [
			{ id: "wp13-own", name: "WP13 Owned", ownerId: subject },
			{ id: "wp13-followed", name: "WP13 Followed", ownerId: admin },
			{ id: "wp13-managed", name: "WP13 Managed", ownerId: colleague },
			{ id: "wp13-shared", name: "WP13 Shared", ownerId: admin },
			{ id: "wp13-hidden", name: "WP13 Hidden", ownerId: admin },
			{
				id: "wp13-public",
				name: "WP13 Public",
				poolState: "PUBLIC",
				poolEnteredAt: new Date(),
			},
		],
	});
	await db.company.update({
		where: { id: "wp13-followed" },
		data: { followingMembers: { create: { userId: subject } } },
	});
	await db.accessRecordShare.create({
		data: { resource: "company", recordId: "wp13-shared", userId: subject },
	});
	for (const [id, reason] of [
		["wp13-own", "owner"],
		["wp13-followed", "follower"],
		["wp13-managed", "managed_department_tree"],
		["wp13-shared", "record_shared"],
		["wp13-hidden", "scope_denied"],
	] as const) {
		const result = await inspect("company", id);
		const actual = await fixture.rpc("companies.byId", { id }, false, 1);
		expect(result.read).toEqual({
			allowed: actual.status === 200 && !!actual.data,
			reason,
		});
	}
	await changeGrants([{ resource: "company", action: "read", scope: "all" }]);
	try {
		const actual = await fixture.rpc(
			"companies.byId",
			{ id: "wp13-hidden" },
			false,
			1,
		);
		expect(actual.data).toBeTruthy();
		expect((await inspect("company", "wp13-hidden")).read).toEqual({
			allowed: true,
			reason: "role_scope",
		});
	} finally {
		await changeGrants();
	}
	const pool = await inspect("company", "wp13-public");
	const actualPool = await fixture.rpc(
		"customerPool.byId",
		{ companyId: "wp13-public" },
		false,
		1,
	);
	expect(actualPool.status).toBe(200);
	expect(pool.read).toEqual({
		allowed: !!actualPool.data,
		reason: "public_pool",
	});
	expect(pool.update.allowed).toBe(false);
	expect(pool.delete.allowed).toBe(false);
	expect(pool.export.allowed).toBe(false);
}, 35000);

test("customer write, export and recycling agree with the actual endpoints", async () => {
	const checked = await inspect("company", "wp13-own");
	expect(checked.update).toEqual({ allowed: true, reason: "owner" });
	expect(checked.export).toEqual({ allowed: true, reason: "owner" });
	expect(checked.delete).toEqual({
		allowed: false,
		reason: "recycle_qualification",
	});
	expect(
		(
			await fixture.rpc(
				"companies.update",
				{ id: "wp13-own", data: { description: "Synthetic permission check" } },
				true,
				1,
			)
		).status,
	).toBe(200);
	expect(
		(
			await fixture.rpc(
				"companies.exportSelected",
				{ ids: ["wp13-own"], columns: ["name"] },
				true,
				1,
			)
		).status,
	).toBe(200);
	expect(
		(
			await fixture.rpc(
				"companies.exportSelected",
				{ ids: ["wp13-hidden"], columns: ["name"] },
				true,
				1,
			)
		).status,
	).toBe(404);
	expect((await inspect("company", "wp13-hidden")).export.allowed).toBe(false);
	const row = await db.company.create({
		data: { name: "WP13 recyclable", ownerId: subject },
	});
	const input = {
		companyId: row.id,
		expectedVersion: 1,
		requestId: randomUUID(),
	};
	expect(
		(await fixture.rpc("customerRecycle.recycle", input, true, 1)).status,
	).toBe(403);
	await changeGrants([
		{ resource: "settings", action: "manage_recycle_bin", scope: "all" },
	]);
	try {
		expect((await inspect("company", row.id)).delete).toEqual({
			allowed: true,
			reason: "owner",
		});
		expect(
			(await fixture.rpc("customerRecycle.recycle", input, true, 1)).status,
		).toBe(200);
		expect((await inspect("company", row.id)).read).toEqual({
			allowed: false,
			reason: "recycled",
		});
	} finally {
		await changeGrants();
	}
});

test("contact and order decisions use the same authorization as record, edit and export endpoints", async () => {
	const contact = await db.contact.create({
		data: {
			firstName: "WP13 Contact",
			ownerId: subject,
			companyId: "wp13-own",
		},
	});
	await db.company.update({
		where: { id: "wp13-own" },
		data: { primaryContactId: contact.id },
	});
	const found = await inspect("contact", contact.id);
	expect(found.read.allowed).toBe(
		!!(await fixture.rpc("contacts.byId", { id: contact.id }, false, 1)).data,
	);
	expect(found.update.allowed).toBe(
		(
			await fixture.rpc(
				"contacts.update",
				{ id: contact.id, data: { title: "Test role" } },
				true,
				1,
			)
		).status === 200,
	);
	expect(found.delete.allowed).toBe(false);
	expect(
		(await fixture.rpc("contacts.delete", { id: contact.id }, true, 1)).status,
	).toBe(403);
	expect(found.export.allowed).toBe(
		(
			await fixture.rpc(
				"companies.exportSelected",
				{ ids: ["wp13-own"], columns: ["primaryContactName"] },
				true,
				1,
			)
		).status === 200,
	);
	expect(found.export.allowed).toBe(true);
	const deal = await db.deal.create({
		data: { name: "WP13 Deal", companyId: "wp13-own", ownerId: subject },
	});
	const order = await db.salesOrder.create({
		data: {
			companyId: deal.companyId,
			dealId: deal.id,
			orderNumber: "WP13-ORDER",
			approvalState: null,
			status: "CONFIRMED",
			totalAmount: 110,
		},
	});
	const policy = await inspect("order", order.id);
	expect(policy.read.allowed).toBe(
		!!(await fixture.rpc("deals.order", { id: order.id }, false, 1)).data,
	);
	expect(policy.read.allowed).toBe(true);
	expect(policy.update.allowed).toBe(
		(
			await fixture.rpc(
				"deals.updateOrder",
				{ id: order.id, data: { notes: "Typed order write" } },
				true,
				1,
			)
		).status === 200,
	);
	expect(policy.update.allowed).toBe(true);
	const preview = await fixture.file(
		`/api/order-documents/wp13-own/orders/${order.id}/preview`,
		1,
	);
	expect(policy.export.allowed).toBe(preview.ok);
	expect(policy.export.allowed).toBe(true);
	expect(policy.delete.allowed).toBe(
		(await fixture.rpc("deals.deleteOrder", { id: order.id }, true, 1))
			.status === 200,
	);
	expect(policy.delete.allowed).toBe(true);
});

test("mailbox grants match thread detail, personal actions and authenticated EML access", async () => {
	const now = new Date();
	const box = await db.mailboxAccount.create({
		data: {
			userId: colleague,
			email: "wp13-shared-mailbox@example.test",
			provider: "ZOHO",
		},
	});
	const thread = await db.emailThread.create({
		data: {
			id: "wp13-private-thread",
			rootMessageId: "wp13-root",
			subject: "WP13 private mail subject",
			firstMessageAt: now,
			lastMessageAt: now,
			messageCount: 1,
		},
	});
	const message = await db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: "wp13-mail-message@example.test",
			fromEmail: box.email,
			recipients: [],
			sentAt: now,
			direction: "INBOUND",
			subject: thread.subject,
			body: "Synthetic private message body",
			syncs: {
				create: { mailboxAccountId: box.id, userId: colleague, source: "zoho" },
			},
		},
	});
	expect(
		(
			await fixture.rpc("accessQuery.records", {
				object: "mail",
				q: "private mail subject",
			})
		).data,
	).toEqual([]);
	expect(
		(await fixture.rpc("accessQuery.records", { object: "mail", q: thread.id }))
			.data,
	).toEqual([{ id: thread.id, label: thread.id }]);
	const threadInput = { threadId: thread.id };
	expect(
		(await fixture.rpc("google.thread", threadInput, false, 1)).status,
	).toBe(404);
	expect((await inspect("mail", thread.id)).read.allowed).toBe(false);
	const grant = await db.mailboxAccountGrant.create({
		data: { mailboxAccountId: box.id, recipientId: subject, canRead: true },
	});
	let checked = await inspect("mail", thread.id);
	expect(checked.read).toEqual({ allowed: true, reason: "mailbox_grant" });
	expect(
		(await fixture.rpc("google.thread", threadInput, false, 1)).status,
	).toBe(200);
	expect(checked.update.allowed).toBe(true);
	expect(
		(await fixture.rpc("google.toggleThreadStar", threadInput, true, 1)).status,
	).toBe(200);
	expect(checked.delete.allowed).toBe(true);
	expect(
		(await fixture.rpc("google.trashThread", threadInput, true, 1)).status,
	).toBe(200);
	const eml = () => fixture.file(`/api/mail/messages/${message.id}/eml`, 1);
	expect(checked.export).toEqual({
		allowed: false,
		reason: "mail_download_denied",
	});
	expect((await eml()).status).toBe(404);
	await db.mailboxAccountGrant.update({
		where: { id: grant.id },
		data: { canDownload: true },
	});
	checked = await inspect("mail", thread.id);
	expect(checked.export).toEqual({ allowed: true, reason: "mailbox_grant" });
	expect((await eml()).status).toBe(200);
});
