import { expect, test } from "bun:test";
import { db, EmailDirection } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { MailExportService } from "../src/google/mail-export.service";
import { MailPurgeService } from "../src/google/mail-purge.service";
import { MailIngestionService } from "../src/mail/mail-ingestion.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

const own = (actions: string[]) =>
	actions.map((action) => ({ resource: "mail", action, scope: "own" }));

test("purge deletes only the reader's copy, stays deleted on sync, and export builds an eml", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned purge",
			slug: "owned-purge",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: "purger-role",
			name: "Purger",
			grants: own(["read", "update", "delete", "purge", "export", "download"]),
		},
	});
	await db.accessRole.create({
		data: {
			id: "plain-role",
			name: "Plain",
			grants: own(["read", "update", "delete"]),
		},
	});
	for (const [id, role] of [
		["alice", "purger-role"],
		["bob", "plain-role"],
	] as const) {
		await db.user.create({
			data: { id, name: id, email: `${id}-login@example.test` },
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId: id, roleIds: [role] } });
	}
	const at = new Date(Date.now() - 3_600_000);
	const shared = await db.emailThread.create({
		data: {
			rootMessageId: "owned-shared",
			subject: "Shared thread",
			firstMessageAt: at,
			lastMessageAt: at,
			messageCount: 1,
		},
	});
	const sharedMessage = await db.emailMessage.create({
		data: {
			threadId: shared.id,
			rfcMessageId: "owned-shared@example.test",
			direction: "INBOUND",
			fromEmail: "buyer@customer.test",
			fromName: "Buyer",
			recipients: [
				{ kind: "to", email: "alice@example.test" },
				{ kind: "cc", email: "bob@example.test" },
				{ kind: "bcc", email: "hidden@example.test" },
			],
			subject: "Shared thread",
			body: "Shared body",
			sentAt: at,
			syncs: {
				create: [
					{
						userId: "alice",
						source: "gmail",
						direction: "INBOUND",
						inbox: true,
					},
					{ userId: "bob", source: "gmail", direction: "INBOUND", inbox: true },
				],
			},
		},
	});
	const solo = await db.emailThread.create({
		data: {
			rootMessageId: "owned-solo",
			subject: "Solo / quote",
			firstMessageAt: at,
			lastMessageAt: at,
			messageCount: 1,
		},
	});
	const soloMessage = await db.emailMessage.create({
		data: {
			threadId: solo.id,
			rfcMessageId: "owned-solo@example.test",
			syncedByUserId: "alice",
			direction: "INBOUND",
			fromEmail: "buyer@customer.test",
			recipients: [{ kind: "to", email: "alice@example.test" }],
			subject: "Solo / quote",
			body: "Solo body",
			bodyHtml: "<p>Solo body</p>",
			sentAt: at,
			syncs: {
				create: {
					userId: "alice",
					source: "gmail",
					direction: "INBOUND",
					inbox: true,
				},
			},
			attachments: {
				create: {
					filename: "quote.pdf",
					mimeType: "application/pdf",
					size: 3,
					content: Buffer.from("pdf"),
				},
			},
		},
	});
	const company = await db.company.create({
		data: { name: "Owned buyer", ownerId: "alice", customerType: "CUSTOMER" },
	});
	await db.activity.create({
		data: {
			type: "EMAIL",
			companyId: company.id,
			emailThreadId: solo.id,
			occurredAt: at,
			createdById: "alice",
		},
	});
	await db.company.update({
		where: { id: company.id },
		data: { lastActivityAt: at },
	});

	const scoped = accessDatabase(db);
	const stamp = new ActivityStampService(scoped);
	const purge = new MailPurgeService(db, stamp);
	const exporter = new MailExportService(db, new AccessService(db));

	const eml = await exporter.eml(soloMessage.id, "alice");
	expect(eml.filename).toBe("Solo   quote.eml".replace(/\s+/g, " "));
	expect(eml.mimeType).toBe("message/rfc822");
	const raw = eml.content.toString("utf8");
	expect(raw).toContain("Message-ID: <owned-solo@example.test>");
	expect(raw).toContain("quote.pdf");
	const sharedEml = (
		await exporter.eml(sharedMessage.id, "alice")
	).content.toString("utf8");
	expect(sharedEml).toContain("bob@example.test");
	expect(sharedEml).not.toContain("hidden@example.test");
	await expect(exporter.eml(soloMessage.id, "bob")).rejects.toThrow(
		"没有执行此操作的权限",
	);

	await expect(purge.purgeThreads([shared.id], "bob")).rejects.toThrow(
		"没有执行此操作的权限",
	);
	await expect(purge.purgeThreads([shared.id], "alice")).rejects.toThrow(
		"请先将邮件移入回收站，再彻底删除",
	);
	await db.mailPersonalState.createMany({
		data: [sharedMessage.id, soloMessage.id].map((messageId) => ({
			userId: "alice",
			messageId,
			isRead: true,
			starred: false,
			deletedAt: new Date(),
		})),
	});
	expect(await purge.purgeThreads([shared.id, solo.id], "alice")).toEqual({
		purged: 2,
	});

	expect(
		await db.emailThread.findUnique({ where: { id: solo.id } }),
	).toBeNull();
	expect(await db.emailAttachment.count()).toBe(0);
	expect(await db.activity.count()).toBe(0);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: company.id } }))
			.lastActivityAt,
	).toBeNull();
	const remaining = await db.emailMessage.findUniqueOrThrow({
		where: { id: sharedMessage.id },
		select: { syncs: { select: { userId: true } } },
	});
	expect(remaining.syncs.map((sync) => sync.userId)).toEqual(["bob"]);
	expect(await db.mailPersonalState.count({ where: { userId: "alice" } })).toBe(
		0,
	);
	expect(await db.mailCopyDeletion.count({ where: { userId: "alice" } })).toBe(
		2,
	);
	expect(await db.accessAudit.count({ where: { action: "mail.purge" } })).toBe(
		1,
	);
	await expect(purge.purgeThreads([shared.id], "alice")).rejects.toThrow(
		"邮件不存在或不是本人邮箱的邮件",
	);

	const ingestion = new MailIngestionService(db, stamp, {
		mailReceived: async () => {},
	} as never);
	const normalized = (rfcMessageId: string, rootMessageId: string) => ({
		rfcMessageId,
		rootMessageId,
		subject: "Again",
		from: { email: "buyer@customer.test", name: "Buyer" },
		recipients: [
			{ email: "alice@example.test", name: null, kind: "to" as const },
		],
		body: "Again",
		bodyHtml: null,
		sentAt: at,
		direction: EmailDirection.INBOUND,
		providerMessageId: rfcMessageId,
		folderId: null,
		isRead: false,
		starred: false,
		attachments: [],
	});
	const gmail = await ingestion.forMailbox({
		source: "gmail",
		userId: "alice",
		mailboxAddress: "alice@example.test",
		autoCreate: false,
	});
	expect(
		(
			await gmail.ingest(
				normalized("owned-shared@example.test", "owned-shared"),
			)
		).status,
	).toBe("suppressed");
	expect(
		(await gmail.ingest(normalized("owned-solo@example.test", "owned-solo")))
			.status,
	).toBe("suppressed");
	expect(await db.emailMessageSync.count({ where: { userId: "alice" } })).toBe(
		0,
	);
	expect(
		await db.emailMessage.count({
			where: { rfcMessageId: "owned-solo@example.test" },
		}),
	).toBe(0);
	const bobGmail = await ingestion.forMailbox({
		source: "gmail",
		userId: "bob",
		mailboxAddress: "bob@example.test",
		autoCreate: false,
	});
	expect(
		(await bobGmail.ingest(normalized("owned-solo@example.test", "owned-solo")))
			.status,
	).toBe("written");

	const imported = await ingestion.forMailbox({
		source: "import",
		userId: "alice",
		mailboxAddress: "alice@example.test",
		autoCreate: false,
	});
	expect(
		(await imported.ingest(normalized("owned-solo@example.test", "owned-solo")))
			.status,
	).toBe("existing");
	expect(await db.mailCopyDeletion.count({ where: { userId: "alice" } })).toBe(
		1,
	);
	expect(
		await db.emailMessageSync.count({
			where: { userId: "alice", source: "import" },
		}),
	).toBe(1);
});
