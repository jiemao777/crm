import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { currentAccess, withAccess } from "../src/access/access-context";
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

test("mailbox copy direction governs lists, search, details and counts without exposing foreign copies", async () => {
	try {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned mail copy view",
				slug: "owned-copy-view",
				createdAt: new Date(),
			},
		});
		await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
		await db.accessRole.create({
			data: {
				id: "mail-view-role",
				name: "Mail view",
				grants: [{ resource: "mail", action: "read", scope: "own" }],
			},
		});
		for (const id of ["sender", "receiver", "viewer", "foreign"]) {
			await db.user.create({
				data: { id, name: id, email: `${id}@example.test` },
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
			await db.accessMember.create({
				data: { userId: id, roleIds: ["mail-view-role"] },
			});
		}
		const sender = await db.mailboxAccount.create({
			data: {
				userId: "sender",
				email: "sender@example.test",
				provider: "GMAIL",
			},
		});
		const receiver = await db.mailboxAccount.create({
			data: {
				userId: "receiver",
				email: "receiver@example.test",
				provider: "GMAIL",
			},
		});
		const foreign = await db.mailboxAccount.create({
			data: {
				userId: "foreign",
				email: "foreign@example.test",
				provider: "GMAIL",
			},
		});
		const foreignSent = await db.mailboxAccountFolder.create({
			data: {
				mailboxAccountId: foreign.id,
				path: "sent",
				kind: "SENT",
			},
		});
		await db.mailboxAccountGrant.create({
			data: {
				mailboxAccountId: receiver.id,
				recipientId: "viewer",
				canRead: true,
			},
		});
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: "owned-shared-copy",
				subject: "Copy direction needle",
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messageCount: 1,
			},
		});
		const message = await db.emailMessage.create({
			data: {
				threadId: thread.id,
				rfcMessageId: "owned-shared-copy@example.test",
				syncedByUserId: "sender",
				direction: "OUTBOUND",
				fromEmail: sender.email,
				recipients: [{ kind: "to", email: receiver.email }],
				subject: "Copy direction needle",
				body: "Owned copy fixture",
				sentAt: new Date(),
				syncs: {
					create: [
						{
							userId: "sender",
							mailboxAccountId: sender.id,
							source: `gmail:${sender.id}`,
							direction: "OUTBOUND",
							mailboxAddress: sender.email,
						},
						{
							userId: "receiver",
							mailboxAccountId: receiver.id,
							source: `gmail:${receiver.id}`,
							direction: "INBOUND",
							inbox: true,
							mailboxAddress: receiver.email,
						},
						{
							userId: "foreign",
							mailboxAccountId: foreign.id,
							source: `gmail:${foreign.id}`,
							direction: "OUTBOUND",
							folderId: foreignSent.id,
							mailboxAddress: foreign.email,
						},
					],
				},
			},
		});
		const scoped = accessDatabase(db);
		const service = new ConversationService(
			scoped,
			{} as never,
			new ActivityStampService(scoped),
		);
		const run = async <T>(userId: string, action: () => Promise<T>) => {
			const context = await new AccessService(db).requestContext(
				userId,
				"google.threads",
				false,
			);
			if (!context) throw Error("Scoped mail member context required");
			return withAccess(context, action);
		};
		const check = async (
			actor: string,
			direction: "INBOUND" | "OUTBOUND",
			folder: "sent" | "inbox",
			accountId?: string,
			scope: "mine" | "shared" = "mine",
		) => {
			const list = await run(actor, () =>
				service.threads(
					{
						folder,
						mailboxAccountId: accountId,
						scope,
						q: "needle",
						keywordField: "subject",
					},
					actor,
				),
			);
			expect(list.threads).toHaveLength(1);
			expect(list.threads[0]?.latest.direction).toBe(direction);
			expect(list.threads[0]?.latest).not.toHaveProperty("syncs");
			const detail = await run(actor, () =>
				service.thread(thread.id, actor, accountId),
			);
			expect(detail.messages).toHaveLength(1);
			expect(detail.messages[0]?.direction).toBe(direction);
			expect(detail.messages[0]).not.toHaveProperty("syncs");
			const counts = await run(actor, () =>
				service.folderCounts(actor, scope, accountId),
			);
			expect(
				counts.find(
					(row) => row.kind === (folder === "sent" ? "SENT" : "INBOX"),
				)?.total,
			).toBe(1);
		};
		await check("sender", "OUTBOUND", "sent");
		await check("sender", "OUTBOUND", "sent", sender.id);
		await check("receiver", "INBOUND", "inbox");
		await check("receiver", "INBOUND", "inbox", receiver.id);
		await check("viewer", "INBOUND", "inbox", undefined, "shared");
		await check("viewer", "INBOUND", "inbox", receiver.id, "shared");
		await db.mailPersonalState.create({
			data: {
				userId: "viewer",
				messageId: message.id,
				isRead: true,
				starred: false,
			},
		});
		const viewerCounts = await run("viewer", () =>
			service.folderCounts("viewer", "shared"),
		);
		expect(viewerCounts.find((row) => row.kind === "INBOX")).toMatchObject({
			total: 1,
			unread: 0,
		});
		const receiverCounts = await run("receiver", () =>
			service.folderCounts("receiver"),
		);
		expect(receiverCounts.find((row) => row.kind === "INBOX")).toMatchObject({
			total: 1,
			unread: 1,
		});
		const restricted = await run("viewer", () => {
			const context = currentAccess();
			if (!context) throw Error("Scoped mail member context required");
			return withAccess(
				{ ...context, readScopes: { EmailMessage: { id: { in: [] } } } },
				() => service.folderCounts("viewer", "shared"),
			);
		});
		expect(
			restricted.every(({ total, unread }) => total === 0 && unread === 0),
		).toBe(true);
		for (const [actor, scope] of [
			["receiver", "mine"],
			["viewer", "shared"],
		] as const) {
			expect(
				(
					await run(actor, () =>
						service.threads({ folder: "sent", scope }, actor),
					)
				).threads,
			).toHaveLength(0);
			expect(
				(await run(actor, () => service.folderCounts(actor, scope))).find(
					(row) => row.kind === "SENT",
				)?.total,
			).toBe(0);
		}
		await expect(
			run("receiver", () => service.thread(thread.id, "receiver", foreign.id)),
		).rejects.toThrow();
		await expect(
			run("viewer", () => service.thread(thread.id, "viewer", sender.id)),
		).rejects.toThrow();
		const second = await db.mailboxAccount.create({
			data: {
				userId: "receiver",
				email: "second@example.test",
				provider: "GMAIL",
			},
		});
		await db.emailMessageSync.create({
			data: {
				messageId: message.id,
				userId: "receiver",
				mailboxAccountId: second.id,
				source: `gmail:${second.id}`,
				direction: "OUTBOUND",
				mailboxAddress: second.email,
			},
		});
		await check("receiver", "OUTBOUND", "sent", second.id);
		await check("receiver", "INBOUND", "inbox", receiver.id);
		await check("receiver", "OUTBOUND", "sent");
		await check("viewer", "INBOUND", "inbox", receiver.id, "shared");
		expect(
			(
				await run("viewer", () =>
					service.threads({ folder: "sent", scope: "shared" }, "viewer"),
				)
			).threads,
		).toHaveLength(0);
		await db.mailboxAccountGrant.deleteMany({
			where: { recipientId: "viewer" },
		});
		expect(
			(
				await run("viewer", () =>
					service.threads({ folder: "all", scope: "shared" }, "viewer"),
				)
			).threads,
		).toHaveLength(0);
		await expect(
			run("viewer", () => service.thread(thread.id, "viewer", receiver.id)),
		).rejects.toThrow();
		const legacyThread = await db.emailThread.create({
			data: {
				rootMessageId: "legacy-copy-null",
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messageCount: 1,
			},
		});
		const legacyMessage = await db.emailMessage.create({
			data: {
				threadId: legacyThread.id,
				rfcMessageId: "legacy-null@example.test",
				syncedByUserId: "sender",
				direction: "INBOUND",
				fromEmail: sender.email,
				recipients: [],
				subject: "Legacy null fallback",
				sentAt: new Date(),
				syncs: {
					create: [
						{
							userId: "receiver",
							mailboxAccountId: receiver.id,
							source: "legacy-null",
							direction: null,
						},
						{
							userId: "sender",
							mailboxAccountId: sender.id,
							source: "legacy-known",
							direction: "OUTBOUND",
						},
					],
				},
			},
		});
		expect(
			(
				await run("receiver", () =>
					service.threads(
						{ folder: "inbox", q: "Legacy null fallback" },
						"receiver",
					),
				)
			).threads[0]?.latest.direction,
		).toBe("INBOUND");
		expect(
			(await run("receiver", () => service.thread(legacyThread.id, "receiver")))
				.messages[0]?.direction,
		).toBe("INBOUND");
		expect(
			(
				await run("sender", () =>
					service.threads(
						{ folder: "sent", q: "Legacy null fallback" },
						"sender",
					),
				)
			).threads[0]?.latest.direction,
		).toBe("OUTBOUND");
		await db.emailMessage.update({
			where: { id: legacyMessage.id },
			data: { direction: "OUTBOUND" },
		});
		expect(
			(
				await run("receiver", () =>
					service.threads(
						{ folder: "sent", q: "Legacy null fallback" },
						"receiver",
					),
				)
			).threads[0]?.latest.direction,
		).toBe("OUTBOUND");
		expect(
			(await db.emailMessage.findUniqueOrThrow({ where: { id: message.id } }))
				.direction,
		).toBe("OUTBOUND");
	} finally {
		await db.$disconnect();
	}
}, 30000);
