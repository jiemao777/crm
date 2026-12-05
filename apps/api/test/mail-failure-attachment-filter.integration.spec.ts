import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	mailPartySearch,
	mailSearchWords,
} from "../src/mail/mail-address-terms";
import { listFailedAttempts } from "../src/mail/mail-failed-attempts";
import { listMailThreads } from "../src/mail/mail-list";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("failed mail uses explicit attachment state before the legacy boolean", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Failure filter",
			slug: "failure-filter",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: false } });
	await db.user.create({
		data: {
			id: "filter-owner",
			name: "Filter owner",
			email: "filter-owner@example.test",
		},
	});
	await db.member.create({
		data: {
			id: "filter-member",
			userId: "filter-owner",
			organizationId: WORKSPACE_ID,
			role: "owner",
			createdAt: new Date(),
		},
	});
	for (const attached of [false, true]) {
		await db.emailSendAttempt.create({
			data: {
				id: attached ? "attached" : "plain",
				userId: "filter-owner",
				messageId: `${attached}@example.test`,
				outcome: "REJECTED",
				fromEmail: "filter-owner@example.test",
				startedAt: new Date("2026-10-12T12:00:00Z"),
				snapshot: {
					to: [{ email: "buyer@example.test" }],
					cc: [],
					bcc: [],
					subject: "Attachment regression",
					body: "Filter only",
					threadId: null,
					inReplyTo: null,
					references: null,
					senderOwnerId: "filter-owner",
				},
				...(attached
					? {
							attachments: {
								create: {
									filename: "quote.pdf",
									mimeType: "application/pdf",
									size: 3,
									content: Buffer.from("pdf"),
								},
							},
						}
					: {}),
			},
		});
	}
	const baseline = await db.emailSendAttempt.findMany({
		orderBy: { id: "asc" },
		include: { attachments: true },
	});
	for (const [filters, expected] of [
		[{ hasAttachment: false }, ["attached", "plain"]],
		[{ attachmentFilter: "all", hasAttachment: true }, ["attached", "plain"]],
		[{ attachmentFilter: "has", hasAttachment: false }, ["attached"]],
		[{ attachmentFilter: "none", hasAttachment: true }, ["plain"]],
		[{ hasAttachment: true }, ["attached"]],
	] as const) {
		const result = await listFailedAttempts(db, ["filter-owner"], {
			folder: "all",
			limit: 50,
			...filters,
		});
		expect(result.items.map((row) => row.id).sort()).toEqual([...expected]);
		expect(result.nextCursor).toBeNull();
	}
	expect(
		await db.emailSendAttempt.findMany({
			orderBy: { id: "asc" },
			include: { attachments: true },
		}),
	).toEqual(baseline);
	expect(await db.emailMessage.count()).toBe(0);
});

test("stored PostgreSQL search words agree with failed-mail matching", async () => {
	for (const value of [
		"security-noreply@linkedin.com",
		"a--b@x.test",
		"AliSourcePro@service.alibaba.com",
		"",
		"a..b",
		"-a@b-",
		"76kiselev@gmail.com",
		"Yulia  Kiseleva",
		"Сергей Киселев",
		"purchase_ert@mail.ru",
		"x2y3",
		"%_",
	]) {
		const rows = await db.$queryRaw<
			{ words: string; party: string }[]
		>`SELECT "mailSearchWords"(${value}) AS words, "mailPartySearch"(${value}, ${value}) AS party`;
		expect(rows[0]?.words).toBe(mailSearchWords(value));
		expect(rows[0]?.party).toBe(mailPartySearch(value, value));
	}
	const at = new Date("2026-10-12T12:00:00Z");
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: "hyphen-search@example.test",
			subject: "Hyphen",
			firstMessageAt: at,
			lastMessageAt: at,
			messageCount: 1,
		},
	});
	const message = await db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: "hyphen-search@example.test",
			syncedByUserId: "filter-owner",
			direction: "INBOUND",
			fromEmail: "security-noreply@linkedin.com",
			recipients: [{ kind: "to", email: "buyer@example.test" }],
			subject: "Hyphen",
			body: "Synthetic",
			snippet: "Synthetic",
			sentAt: at,
			syncs: {
				create: {
					userId: "filter-owner",
					source: "gmail",
					direction: "INBOUND",
					inbox: true,
				},
			},
		},
	});
	expect(message.fromSearch).toBe(
		mailPartySearch(message.fromEmail, message.fromName),
	);
	for (const term of [
		"security",
		"noreply",
		"security-noreply@linkedin.com",
		"secur",
		"linkedin co",
		"curity",
		"reply",
		"noreply security",
	]) {
		const result = await listMailThreads(
			db,
			{ folder: "all", limit: 50, address: term },
			"filter-owner",
		);
		expect(result.threads.map((row) => row.id)).toEqual(
			["curity", "reply", "noreply security"].includes(term) ? [] : [thread.id],
		);
	}
});
