import { expect, test } from "bun:test";
import { type Db, db, EmailDirection } from "@crm/db";
import { mailboxAccountMessages, ownMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import type { HistoryList } from "../src/google/gmail.client";
import { GmailSyncService } from "../src/google/gmail-sync.service";
import { SyncStateService } from "../src/google/sync-state.service";
import { MailIngestionService } from "../src/mail/mail-ingestion.service";
import { mailFolderWhere } from "../src/mail/mail-search";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned Gmail label database required");

test("Gmail label-only changes persist mailbox state without duplicate arrivals", async () => {
	try {
		await db.user.create({
			data: {
				id: "owned-gmail",
				name: "Owned Gmail",
				email: "sender@example.test",
			},
		});
		await db.account.create({
			data: {
				id: "owned-oauth",
				accountId: "owned-gmail",
				providerId: "google",
				userId: "owned-gmail",
			},
		});
		const account = await db.mailboxAccount.create({
			data: {
				userId: "owned-gmail",
				provider: "GMAIL",
				email: "sender@example.test",
				oauthAccountId: "owned-oauth",
			},
		});
		const sync = await db.mailboxSync.create({
			data: {
				userId: "owned-gmail",
				mailboxAccountId: account.id,
				source: "gmail",
				cursor: JSON.stringify({
					historyId: "10",
					mailbox: account.email,
					historyTypesVersion: 1,
				}),
			},
		});
		let history: HistoryList = {
			historyId: "20",
			history: [{ messagesAdded: [{ message: { id: "sent" } }] }],
		};
		const labels = new Map<string, string[]>([
			["sent", ["SENT", "INBOX"]],
			["inbound", ["INBOX", "UNREAD"]],
		]);
		const reads: string[] = [];
		let historyIds = ["historic", "sent"];
		let paged = true;
		const messageDates = new Map<string, string | undefined>();
		const rfcIds = new Map<string, string>();
		const historyCalls: Array<{ startHistoryId: string; pageToken?: string }> =
			[];
		let tasks = 0;
		const scoped = accessDatabase(db);
		const ingestion = new MailIngestionService(
			scoped,
			new ActivityStampService(scoped),
			{
				mailReceived: async () => {
					tasks++;
				},
			} as never,
		);
		const service = new GmailSyncService(
			scoped,
			{
				profile: async () => ({
					outcome: "ok",
					data: { emailAddress: account.email, historyId: "90" },
				}),
				listHistory: async (
					_token: string,
					input: { startHistoryId: string; pageToken?: string },
				) => {
					historyCalls.push(input);
					return { outcome: "ok", data: history };
				},
				listSentMessages: async (
					_token: string,
					options: { pageToken?: string },
				) => ({
					outcome: "ok",
					data: options.pageToken
						? { messages: [{ id: "historic" }] }
						: {
								messages: historyIds.map((id) => ({ id })),
								nextPageToken: paged ? "owned-next" : undefined,
							},
				}),
				getMessage: async (_token: string, id: string) => {
					reads.push(id);
					return {
						outcome: "ok",
						data: {
							id,
							labelIds: labels.get(id),
							internalDate: messageDates.has(id)
								? messageDates.get(id)
								: "1791115200000",
							payload: {
								mimeType: "text/plain",
								headers: [
									{
										name: "From",
										value:
											id === "sent" || id === "historic"
												? "alias@example.test"
												: "buyer@example.test",
									},
									{
										name: "To",
										value:
											id === "sent" || id === "historic"
												? "buyer@example.test"
												: account.email,
									},
									{
										name: "Message-ID",
										value: `<${rfcIds.get(id) ?? id}@example.test>`,
									},
									{ name: "Subject", value: "Owned label fixture" },
								],
								body: {
									data: Buffer.from("Owned fixture").toString("base64url"),
								},
							},
						},
					};
				},
			} as never,
			{
				accessTokenFor: async () => ({
					outcome: "ok",
					accessToken: "owned-fixture",
				}),
			} as never,
			new SyncStateService(scoped),
			ingestion,
		);
		const run = async () =>
			service.sync(
				await db.mailboxSync.findUniqueOrThrow({ where: { id: sync.id } }),
			);
		expect((await run()).status).toBe("synced");
		const first = await db.emailMessageSync.findFirstOrThrow({
			where: { mailboxAccountId: account.id, providerMessageId: "sent" },
		});
		expect(first.inbox).toBe(true);
		expect(
			(
				await db.mailboxAccountFolder.findUniqueOrThrow({
					where: { id: first.folderId! },
				})
			).kind,
		).toBe("SENT");
		const arrival = first.createdAt.getTime();
		expect(first.direction).toBe(EmailDirection.OUTBOUND);
		expect(
			await db.emailMessage.findUniqueOrThrow({
				where: { id: first.messageId },
			}),
		).toMatchObject({
			direction: EmailDirection.OUTBOUND,
			fromEmail: "alias@example.test",
		});
		expect(tasks).toBe(1);
		expect(await db.mailAutoReplyEvent.count()).toBe(0);
		labels.set("sent", []);
		history = {
			historyId: "30",
			history: [
				{
					labelsRemoved: [
						{ message: { id: "sent" }, labelIds: ["SENT"] },
						{ message: { id: "sent" }, labelIds: ["INBOX"] },
					],
				},
			],
		};
		expect((await run()).messagesWritten).toBe(0);
		const removed = await db.emailMessageSync.findUniqueOrThrow({
			where: { id: first.id },
		});
		expect(removed.inbox).toBe(false);
		expect(removed.folderId).toBeNull();
		expect(removed.createdAt.getTime()).toBe(arrival);
		expect(reads.filter((id) => id === "sent")).toHaveLength(2);
		expect(await db.emailMessage.count()).toBe(1);
		expect(await db.emailMessageSync.count()).toBe(1);
		expect(tasks).toBe(1);
		labels.set("sent", ["SENT"]);
		await db.emailMessage.update({
			where: { id: first.messageId },
			data: { direction: EmailDirection.INBOUND },
		});
		history = {
			historyId: "40",
			history: [
				{ labelsAdded: [{ message: { id: "sent" }, labelIds: ["SENT"] }] },
			],
		};
		expect((await run()).status).toBe("synced");
		expect(
			(await db.emailMessageSync.findUniqueOrThrow({ where: { id: first.id } }))
				.folderId,
		).toBe(first.folderId);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: first.messageId },
				})
			).direction,
		).toBe(EmailDirection.OUTBOUND);
		history = {
			historyId: "50",
			history: [{ messagesAdded: [{ message: { id: "inbound" } }] }],
		};
		expect((await run()).messagesWritten).toBe(1);
		const inbound = await db.emailMessageSync.findFirstOrThrow({
			where: { mailboxAccountId: account.id, providerMessageId: "inbound" },
		});
		expect(inbound.inbox).toBe(true);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: inbound.messageId },
				})
			).direction,
		).toBe(EmailDirection.INBOUND);
		expect(await db.mailAutoReplyEvent.count()).toBe(1);
		expect(tasks).toBe(2);
		const replyEvent = await db.customerMailReplyEvent.findUniqueOrThrow({
			where: { sourceSyncId: inbound.id },
		});
		const processedAt = new Date();
		await db.customerMailReplyEvent.update({
			where: { id: replyEvent.id },
			data: { processedAt },
		});
		await db.mailPersonalState.create({
			data: {
				userId: "owned-gmail",
				messageId: inbound.messageId,
				isRead: true,
				starred: true,
			},
		});
		labels.set("inbound", []);
		history = {
			historyId: "60",
			history: [
				{
					labelsRemoved: [
						{ message: { id: "inbound" }, labelIds: ["INBOX", "UNREAD"] },
					],
				},
			],
		};
		expect((await run()).messagesWritten).toBe(0);
		expect(
			(
				await db.emailMessageSync.findUniqueOrThrow({
					where: { id: inbound.id },
				})
			).inbox,
		).toBe(false);
		expect(await db.mailAutoReplyEvent.count()).toBe(1);
		expect(await db.emailMessage.count()).toBe(2);
		expect(await db.emailMessageSync.count()).toBe(2);
		expect(tasks).toBe(2);
		expect(await db.customerMailReplyEvent.count()).toBe(1);
		const unchangedReplyEvent =
			await db.customerMailReplyEvent.findUniqueOrThrow({
				where: { id: replyEvent.id },
			});
		expect(unchangedReplyEvent.processedAt?.getTime()).toBe(
			processedAt.getTime(),
		);
		expect(unchangedReplyEvent.receivedAt?.getTime()).toBe(
			replyEvent.receivedAt?.getTime(),
		);
		expect(
			await db.mailPersonalState.findUniqueOrThrow({
				where: {
					userId_messageId: {
						userId: "owned-gmail",
						messageId: inbound.messageId,
					},
				},
			}),
		).toMatchObject({ isRead: true, starred: true });
		expect(
			JSON.parse(
				(await db.mailboxSync.findUniqueOrThrow({ where: { id: sync.id } }))
					.cursor!,
			).historyId,
		).toBe("60");
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned Gmail history",
				slug: "owned-gmail-history",
				createdAt: new Date(),
			},
		});
		await db.member.create({
			data: {
				id: "owned-gmail-member",
				userId: "owned-gmail",
				organizationId: WORKSPACE_ID,
				role: "owner",
				createdAt: new Date(),
			},
		});
		await db.member.update({
			where: { id: "owned-gmail-member" },
			data: { role: "member" },
		});
		await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
		await db.accessRole.create({
			data: {
				id: "owned-gmail-role",
				name: "Owned Gmail role",
				grants: [
					{ resource: "mail", action: "read", scope: "own" },
					{ resource: "mail", action: "update", scope: "own" },
				],
			},
		});
		await db.accessMember.create({
			data: { userId: "owned-gmail", roleIds: ["owned-gmail-role"] },
		});
		const context = await new AccessService(db).requestContext(
			"owned-gmail",
			"google.continueGmailSentBackfill",
			true,
		);
		if (!context) throw Error("Actual scoped member context required");
		const range = {
			after: new Date("2026-01-01T00:00:00Z"),
			before: new Date("2026-10-11T00:00:00Z"),
		};
		expect(
			await service.sentBackfillState("owned-gmail", account.id),
		).toMatchObject({ pending: false, connected: true });
		await expect(
			service.sentBackfillState("owned-gmail", "foreign-account"),
		).rejects.toThrow();
		await expect(
			service.queueSentBackfill("owned-gmail", account.id, {
				after: range.before,
				before: range.after,
			}),
		).rejects.toThrow();
		await expect(
			service.queueSentBackfill("owned-gmail", "foreign-account", range),
		).rejects.toThrow();
		expect(
			await service.queueSentBackfill("owned-gmail", account.id, range),
		).toMatchObject({ queued: true });
		expect(
			await service.sentBackfillState("owned-gmail", account.id),
		).toMatchObject({
			pending: true,
			after: range.after.toISOString(),
			before: range.before.toISOString(),
		});
		await expect(
			service.queueSentBackfill("owned-gmail", account.id, range),
		).rejects.toThrow();
		labels.set("historic", ["SENT"]);
		await db.user.update({
			where: { id: "owned-gmail" },
			data: { disabledAt: new Date() },
		});
		expect((await run()).status).toBe("failed");
		expect(await db.emailMessage.count()).toBe(2);
		await db.user.update({
			where: { id: "owned-gmail" },
			data: { disabledAt: null },
		});
		expect((await withAccess(context, run)).messagesWritten).toBe(1);
		const midway = await db.mailboxSync.findUniqueOrThrow({
			where: { id: sync.id },
		});
		expect(JSON.parse(midway.cursor!).sentBackfill.pageToken).toBe(
			"owned-next",
		);
		expect(JSON.parse(midway.cursor!).historyId).toBe("60");
		expect(tasks).toBe(2);
		expect(await db.mailAutoReplyEvent.count()).toBe(1);
		expect(await db.customerMailReplyEvent.count()).toBe(1);
		expect((await withAccess(context, run)).messagesWritten).toBe(0);
		const completed = await db.mailboxSync.findUniqueOrThrow({
			where: { id: sync.id },
		});
		expect(JSON.parse(completed.cursor!).sentBackfill).toBeUndefined();
		expect(JSON.parse(completed.cursor!).historyId).toBe("60");
		expect(
			await service.sentBackfillState("owned-gmail", account.id),
		).toMatchObject({ pending: false, connected: true, error: null });
		expect(await db.emailMessage.count()).toBe(3);
		expect(await db.emailMessageSync.count()).toBe(3);
		const historic = await db.emailMessageSync.findFirstOrThrow({
			where: { providerMessageId: "historic" },
		});
		expect(historic.folderId).toBe(first.folderId);
		expect(historic.inbox).toBe(false);
		paged = false;
		historyIds = [
			"lower",
			"first-boundary",
			"last-boundary",
			"upper",
			"removed-sent",
		];
		const start = 1791115200300;
		const end = 1791115200800;
		for (const [id, date] of [
			["lower", start - 1],
			["first-boundary", start],
			["last-boundary", end - 1],
			["upper", end],
			["removed-sent", start + 1],
		] as const) {
			labels.set(id, ["SENT"]);
			messageDates.set(id, String(date));
		}
		labels.set("removed-sent", []);
		await service.queueSentBackfill("owned-gmail", account.id, {
			after: new Date(start),
			before: new Date(end),
		});
		expect((await withAccess(context, run)).messagesWritten).toBe(2);
		for (const id of ["lower", "upper", "removed-sent"])
			expect(
				await db.emailMessageSync.count({ where: { providerMessageId: id } }),
			).toBe(0);
		for (const id of ["first-boundary", "last-boundary"])
			expect(
				await db.emailMessageSync.count({ where: { providerMessageId: id } }),
			).toBe(1);
		expect(await db.emailMessage.count()).toBe(5);
		expect(tasks).toBe(2);
		historyIds = ["missing-date"];
		labels.set("missing-date", ["SENT"]);
		messageDates.set("missing-date", undefined);
		await service.queueSentBackfill("owned-gmail", account.id, {
			after: new Date(start),
			before: new Date(end),
		});
		const pendingCursor = (
			await db.mailboxSync.findUniqueOrThrow({ where: { id: sync.id } })
		).cursor;
		expect((await withAccess(context, run)).status).toBe("failed");
		expect(
			(await db.mailboxSync.findUniqueOrThrow({ where: { id: sync.id } }))
				.cursor,
		).toBe(pendingCursor);
		expect(await db.emailMessage.count()).toBe(5);
		messageDates.set("missing-date", String(start + 1));
		expect((await withAccess(context, run)).messagesWritten).toBe(1);
		expect(await db.emailMessage.count()).toBe(6);
		expect(await db.mailAutoReplyEvent.count()).toBe(1);
		expect(await db.customerMailReplyEvent.count()).toBe(1);
		await db.user.create({
			data: {
				id: "owned-other-reader",
				name: "Other fixture reader",
				email: "other@example.test",
			},
		});
		const foreignCopy = await db.emailMessageSync.create({
			data: {
				messageId: first.messageId,
				userId: "owned-other-reader",
				source: "gmail",
				mailboxAddress: "other@example.test",
				providerMessageId: "foreign-native",
				direction: EmailDirection.INBOUND,
			},
		});
		await db.emailMessage.update({
			where: { id: first.messageId },
			data: { direction: EmailDirection.INBOUND },
		});
		history = {
			historyId: "100",
			history: [
				{ labelsAdded: [{ message: { id: "sent" }, labelIds: ["SENT"] }] },
			],
		};
		expect((await withAccess(context, run)).messagesWritten).toBe(0);
		expect(
			(await db.emailMessageSync.findUniqueOrThrow({ where: { id: first.id } }))
				.direction,
		).toBe(EmailDirection.OUTBOUND);
		expect(
			(
				await db.emailMessageSync.findUniqueOrThrow({
					where: { id: foreignCopy.id },
				})
			).direction,
		).toBe(EmailDirection.INBOUND);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: first.messageId },
				})
			).direction,
		).toBe(EmailDirection.INBOUND);
		await db.emailMessageSync.delete({ where: { id: foreignCopy.id } });
		const secondAccount = await db.mailboxAccount.create({
			data: {
				userId: "owned-gmail",
				provider: "GMAIL",
				email: "second@example.test",
			},
		});
		const secondCopy = await db.emailMessageSync.create({
			data: {
				messageId: first.messageId,
				userId: "owned-gmail",
				source: `gmail:${secondAccount.id}`,
				mailboxAccountId: secondAccount.id,
				mailboxAddress: secondAccount.email,
				providerMessageId: "other-native",
			},
		});
		expect((await withAccess(context, run)).messagesWritten).toBe(0);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: first.messageId },
				})
			).direction,
		).toBe(EmailDirection.INBOUND);
		await db.emailMessageSync.delete({ where: { id: secondCopy.id } });
		await db.emailMessage.update({
			where: { id: first.messageId },
			data: { gmailMessageId: "different-native" },
		});
		expect((await withAccess(context, run)).messagesWritten).toBe(0);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: first.messageId },
				})
			).direction,
		).toBe(EmailDirection.INBOUND);
		await db.emailMessage.update({
			where: { id: first.messageId },
			data: { gmailMessageId: "sent" },
		});
		expect((await withAccess(context, run)).messagesWritten).toBe(0);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: first.messageId },
				})
			).direction,
		).toBe(EmailDirection.OUTBOUND);
		const retainedEvent = await db.customerMailReplyEvent.findUniqueOrThrow({
			where: { sourceSyncId: inbound.id },
		});
		const survivingCopy = await db.emailMessageSync.create({
			data: {
				messageId: inbound.messageId,
				userId: "owned-gmail",
				source: `gmail:${secondAccount.id}`,
				mailboxAccountId: secondAccount.id,
				mailboxAddress: secondAccount.email,
				providerMessageId: "other-inbound",
				inbox: true,
				direction: "INBOUND",
			},
		});
		const otherUserCopy = await db.emailMessageSync.create({
			data: {
				messageId: inbound.messageId,
				userId: "owned-other-reader",
				source: "gmail",
				mailboxAddress: "other@example.test",
				providerMessageId: "foreign-inbound",
				inbox: true,
			},
		});
		for (const path of ["TRASH", "SPAM"] as const) {
			labels.set("inbound", [path]);
			history = {
				historyId: path === "TRASH" ? "101" : "102",
				history: [
					{ labelsAdded: [{ message: { id: "inbound" }, labelIds: [path] }] },
				],
			};
			await withAccess(context, run);
			const moved = await db.emailMessageSync.findUniqueOrThrow({
				where: { id: inbound.id },
				include: { folder: true },
			});
			expect(moved.folder?.path).toBe(path);
			expect(moved.folder?.kind).toBe("OTHER");
			expect(moved.inbox).toBe(false);
			expect(
				await db.emailMessage.count({
					where: {
						id: inbound.messageId,
						AND: [
							mailboxAccountMessages("owned-gmail", account.id),
							mailFolderWhere(path, { mailboxAccountId: account.id }),
						],
					},
				}),
			).toBe(1);
			expect(
				(
					await db.emailMessageSync.findUniqueOrThrow({
						where: { id: survivingCopy.id },
					})
				).inbox,
			).toBe(true);
		}
		history = {
			historyId: "103",
			history: [{ messagesDeleted: [{ message: { id: "inbound" } }] }],
		};
		const beforeReads = reads.length;
		await db.mailboxSync.update({
			where: { id: sync.id },
			data: {
				cursor: JSON.stringify({
					historyId: "102",
					mailbox: account.email,
					historyTypesVersion: 1,
					pageToken: "old-selection-page",
					offset: 120,
				}),
			},
		});
		await withAccess(context, run);
		expect(historyCalls.at(-1)).toEqual({
			startHistoryId: "102",
			pageToken: undefined,
		});
		expect(
			JSON.parse(
				(await db.mailboxSync.findUniqueOrThrow({ where: { id: sync.id } }))
					.cursor ?? "{}",
			),
		).toMatchObject({ historyId: "103", historyTypesVersion: 2 });
		const removedCopy = await db.emailMessageSync.findUniqueOrThrow({
			where: { id: inbound.id },
		});
		expect(removedCopy.providerDeletedAt).toBeInstanceOf(Date);
		expect(removedCopy.folderId).toBeNull();
		expect(
			await db.emailMessageSync.findUniqueOrThrow({
				where: { id: otherUserCopy.id },
			}),
		).toEqual(otherUserCopy);
		expect(reads.length).toBe(beforeReads);
		expect(
			await db.emailMessage.count({
				where: {
					id: inbound.messageId,
					...mailboxAccountMessages("owned-gmail", account.id),
				},
			}),
		).toBe(0);
		expect(
			await db.emailMessage.count({
				where: {
					id: inbound.messageId,
					...mailboxAccountMessages("owned-gmail", secondAccount.id),
				},
			}),
		).toBe(1);
		expect(
			await db.customerMailReplyEvent.findUniqueOrThrow({
				where: { id: retainedEvent.id },
			}),
		).toEqual(retainedEvent);
		expect(
			await db.emailMessage.count({ where: { id: inbound.messageId } }),
		).toBe(1);
		await withAccess(context, run);
		expect(
			(
				await db.emailMessageSync.findUniqueOrThrow({
					where: { id: inbound.id },
				})
			).providerDeletedAt?.getTime(),
		).toBe(removedCopy.providerDeletedAt?.getTime());
		await db.emailMessageSync.update({
			where: { id: survivingCopy.id },
			data: { providerDeletedAt: new Date() },
		});
		await db.emailMessage.update({
			where: { id: inbound.messageId },
			data: { syncedByUserId: "owned-gmail" },
		});
		expect(
			await db.emailMessage.count({
				where: { id: inbound.messageId, ...ownMailMessages("owned-gmail") },
			}),
		).toBe(0);
		rfcIds.set("restored-inbound", "inbound");
		const beforeFailedRestore = await db.emailMessageSync.findUniqueOrThrow({
			where: { id: inbound.id },
		});
		let injectedFailures = 0;
		const failingDb = new Proxy(scoped, {
			get(target, property, receiver) {
				if (property !== "emailMessageSync")
					return Reflect.get(target, property, receiver);
				return new Proxy(target.emailMessageSync, {
					get(delegate, method) {
						if (method === "update")
							return async () => {
								injectedFailures++;
								expect(
									(
										await scoped.emailMessageSync.findUniqueOrThrow({
											where: { id: inbound.id },
										})
									).providerDeletedAt,
								).toBeInstanceOf(Date);
								expect(
									await scoped.emailMessageSync.count({
										where: { id: otherUserCopy.id },
									}),
								).toBe(0);
								throw new Error("Owned injected copy update failure");
							};
						return Reflect.get(delegate, method);
					},
				});
			},
		}) as Db;
		const failedIngestion = new MailIngestionService(
			failingDb,
			new ActivityStampService(failingDb),
			{ mailReceived: async () => {} } as never,
		);
		const failedSession = await failedIngestion.forMailbox({
			source: "gmail",
			userId: "owned-gmail",
			mailboxAddress: account.email,
			mailboxAccountId: account.id,
			autoCreate: false,
		});
		const original = await db.emailMessage.findUniqueOrThrow({
			where: { id: inbound.messageId },
		});
		await expect(
			withAccess(context, () =>
				failedSession.ingest({
					rfcMessageId: original.rfcMessageId,
					rootMessageId: original.rfcMessageId,
					subject: original.subject,
					from: { email: original.fromEmail, name: original.fromName },
					recipients: [],
					body: original.body ?? "",
					bodyHtml: null,
					sentAt: original.sentAt,
					direction: "INBOUND",
					providerMessageId: "restored-inbound",
					folderId: null,
					inbox: true,
					isRead: true,
					starred: false,
					attachments: [],
				}),
			),
		).rejects.toThrow("Owned injected copy update failure");
		expect(injectedFailures).toBe(1);
		expect(
			await db.emailMessageSync.findUniqueOrThrow({
				where: { id: inbound.id },
			}),
		).toEqual(beforeFailedRestore);
		expect(
			await db.emailMessage.count({
				where: { id: inbound.messageId, ...ownMailMessages("owned-gmail") },
			}),
		).toBe(0);
		labels.set("restored-inbound", ["INBOX"]);
		history = {
			historyId: "104",
			history: [{ messagesAdded: [{ message: { id: "restored-inbound" } }] }],
		};
		await withAccess(context, run);
		const restored = await db.emailMessageSync.findUniqueOrThrow({
			where: { id: inbound.id },
		});
		expect(restored.providerDeletedAt).toBeNull();
		expect(restored.providerMessageId).toBe("restored-inbound");
		expect(restored.inbox).toBe(true);
		expect(
			await db.emailMessage.count({
				where: { id: inbound.messageId, ...ownMailMessages("owned-gmail") },
			}),
		).toBe(1);
		expect(
			await db.customerMailReplyEvent.findUniqueOrThrow({
				where: { id: retainedEvent.id },
			}),
		).toEqual(retainedEvent);
		history = {
			historyId: "105",
			history: [{ messagesDeleted: [{ message: { id: "inbound" } }] }],
		};
		await withAccess(context, run);
		expect(
			(
				await db.emailMessageSync.findUniqueOrThrow({
					where: { id: inbound.id },
				})
			).providerDeletedAt,
		).toBeNull();
	} finally {
		await db.$disconnect();
	}
}, 30000);
