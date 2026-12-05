import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("the sent view lists the reader's own message by recipient without unread state", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned sent list",
			slug: "owned-sent-list",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: "sent-list-role",
			name: "Sent list",
			grants: [{ resource: "mail", action: "read", scope: "own" }],
		},
	});
	await db.user.create({
		data: { id: "alice", name: "alice", email: "alice-login@example.test" },
	});
	await db.member.create({
		data: {
			id: "member-alice",
			userId: "alice",
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessMember.create({
		data: { userId: "alice", roleIds: ["sent-list-role"] },
	});
	const account = await db.mailboxAccount.create({
		data: { userId: "alice", email: "alice@example.test", provider: "GMAIL" },
	});
	const sentAt = new Date(Date.now() - 120_000);
	const repliedAt = new Date(Date.now() - 60_000);
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: "owned-sent-root",
			subject: "Quotation needle",
			firstMessageAt: sentAt,
			lastMessageAt: repliedAt,
			messageCount: 2,
		},
	});
	const sent = await db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: "owned-sent-root@example.test",
			syncedByUserId: "alice",
			direction: "OUTBOUND",
			fromEmail: account.email,
			fromName: "Alice",
			recipients: [
				{ kind: "to", email: "buyer@customer.test", name: "Buyer Ltd" },
				{ kind: "to", email: "second@customer.test" },
				{ kind: "cc", email: "cc@customer.test", name: "Copied" },
			],
			subject: "Quotation needle",
			body: "Owned sent fixture",
			snippet: "Our quotation",
			sentAt,
			isRead: false,
			syncs: {
				create: {
					userId: "alice",
					mailboxAccountId: account.id,
					source: `gmail:${account.id}`,
					direction: "OUTBOUND",
					mailboxAddress: account.email,
				},
			},
		},
	});
	const reply = await db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: "owned-sent-reply@example.test",
			syncedByUserId: "alice",
			direction: "INBOUND",
			fromEmail: "buyer@customer.test",
			fromName: "Buyer Ltd",
			recipients: [{ kind: "to", email: account.email }],
			subject: "Re: Quotation needle",
			body: "Owned reply fixture",
			snippet: "Thanks",
			sentAt: repliedAt,
			isRead: false,
			syncs: {
				create: {
					userId: "alice",
					mailboxAccountId: account.id,
					source: `gmail:${account.id}`,
					direction: "INBOUND",
					inbox: true,
					mailboxAddress: account.email,
				},
			},
		},
	});
	const scoped = accessDatabase(db);
	const service = new ConversationService(
		scoped,
		{} as never,
		new ActivityStampService(scoped),
	);
	const list = async (folder: "sent" | "inbox" | "all") => {
		const context = await new AccessService(db).requestContext(
			"alice",
			"google.threads",
			false,
		);
		if (!context) throw Error("Scoped mail member context required");
		const result = await withAccess(context, () =>
			service.threads(
				{ folder, q: "needle", keywordField: "subject" },
				"alice",
			),
		);
		expect(result.threads).toHaveLength(1);
		const [row] = result.threads;
		if (!row) throw Error("Thread row required");
		return row;
	};

	const sentRow = await list("sent");
	expect(sentRow.latest.id).toBe(sent.id);
	expect(sentRow.latest.direction).toBe("OUTBOUND");
	expect(sentRow.latest.recipients).toEqual([
		{ email: "buyer@customer.test", name: "Buyer Ltd" },
		{ email: "second@customer.test", name: null },
	]);
	expect(sentRow.unread).toBe(false);
	expect(sentRow.latest).not.toHaveProperty("syncs");

	const inboxRow = await list("inbox");
	expect(inboxRow.latest.id).toBe(reply.id);
	expect(inboxRow.latest.direction).toBe("INBOUND");
	expect(inboxRow.unread).toBe(true);

	const allRow = await list("all");
	expect(allRow.latest.id).toBe(reply.id);
	expect(allRow.unread).toBe(true);
	expect(allRow.latest.recipients).toEqual([
		{ email: account.email, name: null },
	]);

	const count = async (filters: Record<string, string>) => {
		const context = await new AccessService(db).requestContext(
			"alice",
			"google.threads",
			false,
		);
		if (!context) throw Error("Scoped mail member context required");
		return (
			await withAccess(context, () =>
				service.threads(
					{ folder: "all", q: "needle", keywordField: "subject", ...filters },
					"alice",
				),
			)
		).threads.length;
	};
	expect(await count({ readState: "unread" })).toBe(1);
	expect(await count({ readState: "read" })).toBe(0);
	await db.mailPersonalState.create({
		data: {
			userId: "alice",
			messageId: reply.id,
			isRead: true,
			starred: false,
		},
	});
	await db.mailPersonalState.create({
		data: { userId: "alice", messageId: sent.id, isRead: true, starred: false },
	});
	expect(await count({ readState: "read" })).toBe(1);
	expect(await count({ readState: "unread" })).toBe(0);
	expect(await count({ starState: "starred" })).toBe(0);
	expect(await count({ starState: "unstarred" })).toBe(1);
	await db.mailPersonalState.update({
		where: { userId_messageId: { userId: "alice", messageId: sent.id } },
		data: { starred: true },
	});
	expect(await count({ starState: "starred" })).toBe(1);
	expect(await count({ starState: "unstarred" })).toBe(0);
	expect(await count({ mailDirection: "sent" })).toBe(1);
	expect(await count({ mailDirection: "received" })).toBe(1);
	expect(await count({ sendState: "succeeded" })).toBe(0);
	await db.emailSendAttempt.create({
		data: {
			id: "owned-attempt",
			userId: "alice",
			messageId: sent.rfcMessageId,
			snapshot: {},
			outcome: "ACCEPTED",
		},
	});
	expect(await count({ sendState: "succeeded" })).toBe(1);
	expect(await count({ sendState: "failed" })).toBe(0);
	const company = await db.company.create({
		data: { name: "Owned buyer", ownerId: "alice", customerType: "CUSTOMER" },
	});
	const contact = await db.contact.create({
		data: { firstName: "Buyer", companyId: company.id, ownerId: "alice" },
	});
	expect(await count({ companyId: company.id })).toBe(0);
	await db.emailThread.update({
		where: { id: thread.id },
		data: { companyId: company.id, contactId: contact.id },
	});
	expect(await count({ companyId: company.id })).toBe(1);
	expect(await count({ companyId: company.id, contactId: contact.id })).toBe(1);
	expect(await count({ companyId: "owned-other-company" })).toBe(0);
	expect(await count({ contactId: "owned-other-contact" })).toBe(0);
});
