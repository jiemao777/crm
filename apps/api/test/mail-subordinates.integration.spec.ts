import { afterAll, expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import { MailSubordinatesService } from "../src/google/mail-subordinates.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

afterAll(async () => {
	await db.$disconnect();
});

test("department managers read subordinate mailboxes only through the managed tree scope", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned subordinate mail",
			slug: "owned-subordinate-mail",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: "manager-role",
			name: "Manager",
			grants: [
				{ resource: "mail", action: "read", scope: "managed_department_tree" },
			],
		},
	});
	await db.accessRole.create({
		data: {
			id: "member-role",
			name: "Member",
			grants: [{ resource: "mail", action: "read", scope: "own" }],
		},
	});
	const parent = await db.accessTeam.create({ data: { name: "Sales" } });
	const child = await db.accessTeam.create({
		data: { name: "Sales East", parentId: parent.id },
	});
	const other = await db.accessTeam.create({ data: { name: "Support" } });
	const people = [
		["manager", "manager-role", [parent.id], [parent.id]],
		["same-level-manager", "manager-role", [parent.id], [parent.id]],
		["direct", "member-role", [parent.id], []],
		["nested", "member-role", [child.id], []],
		["outsider", "member-role", [other.id], []],
		["peer", "member-role", [other.id], []],
	] as const;
	for (const [id, role, teamIds, managedTeamIds] of people) {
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
		await db.accessMember.create({
			data: {
				userId: id,
				roleIds: [role],
				teamIds: [...teamIds],
				managedTeamIds: [...managedTeamIds],
			},
		});
	}
	const message = async (key: string, owner: string) => {
		const at = new Date(Date.now() - 60_000);
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: `owned-${key}`,
				subject: `Thread ${key}`,
				firstMessageAt: at,
				lastMessageAt: at,
				messageCount: 1,
			},
		});
		const row = await db.emailMessage.create({
			data: {
				threadId: thread.id,
				rfcMessageId: `owned-${key}@example.test`,
				syncedByUserId: owner,
				direction: "INBOUND",
				fromEmail: "buyer@customer.test",
				recipients: [{ kind: "to", email: `${owner}@example.test` }],
				subject: `Thread ${key}`,
				body: `Body ${key}`,
				snippet: `Snippet ${key}`,
				sentAt: at,
				syncs: {
					create: {
						userId: owner,
						source: "gmail",
						direction: "INBOUND",
						inbox: true,
					},
				},
				attachments: {
					create: {
						filename: `${key}.pdf`,
						mimeType: "application/pdf",
						size: 3,
						content: Buffer.from("pdf"),
					},
				},
			},
			select: { attachments: { select: { id: true } } },
		});
		return { threadId: thread.id, attachmentId: row.attachments[0]?.id ?? "" };
	};
	const nested = await message("nested", "nested");
	await message("same-level-manager", "same-level-manager");
	const outsider = await message("outsider", "outsider");
	await db.accessMailboxGrant.create({
		data: { ownerId: "outsider", recipientId: "nested", canRead: true },
	});

	const scoped = accessDatabase(db);
	const conversations = new ConversationService(
		scoped,
		{} as never,
		new ActivityStampService(scoped),
	);
	const service = new MailSubordinatesService(
		scoped,
		new AccessService(db),
		conversations,
	);
	const as = async <T>(
		userId: string,
		path: string,
		operation: () => Promise<T>,
	) => {
		const context = await new AccessService(db).requestContext(
			userId,
			path,
			false,
		);
		if (!context) throw Error("Scoped context required");
		return withAccess(context, operation);
	};

	const members = await as("manager", "mailSubordinates.members", () =>
		service.members("manager"),
	);
	expect(members.members.map((member) => member.id).sort()).toEqual([
		"direct",
		"nested",
	]);
	expect(members.members.every((member) => !member.canDownload)).toBe(true);
	await expect(
		as("manager", "mailSubordinates.threads", () =>
			service.threads("manager", {
				subordinateId: "same-level-manager",
				folder: "all",
			}),
		),
	).rejects.toThrow("没有查看该下属邮件的权限");

	const list = await as("manager", "mailSubordinates.threads", () =>
		service.threads("manager", {
			subordinateId: "nested",
			folder: "all",
			limit: 50,
		}),
	);
	expect(list.threads.map((row) => row.id)).toEqual([nested.threadId]);
	const direct = await message("direct", "direct");
	await db.emailMessageSync.create({
		data: {
			userId: "direct",
			messageId: (
				await db.emailMessage.findUniqueOrThrow({
					where: { rfcMessageId: "owned-nested@example.test" },
				})
			).id,
			source: "shared-gmail",
			direction: "INBOUND",
			inbox: true,
		},
	});
	const aggregate = await as("manager", "mailSubordinates.threads", () =>
		service.threads("manager", { folder: "all", limit: 1 }),
	);
	expect(aggregate.threads.length).toBe(1);
	expect(aggregate.threads[0]?.canManage).toBe(false);
	expect(aggregate.nextCursor).not.toBeNull();
	const next = await as("manager", "mailSubordinates.threads", () =>
		service.threads("manager", {
			folder: "all",
			limit: 1,
			cursor: aggregate.nextCursor ?? undefined,
		}),
	);
	expect(
		[...aggregate.threads, ...next.threads].map((row) => row.id).sort(),
	).toEqual([nested.threadId, direct.threadId].sort());
	expect(next.nextCursor).toBeNull();
	expect(aggregate.threads[0]?.subordinateId).toBeTruthy();
	const grouped = await as("manager", "mailSubordinates.groups", () =>
		service.groups("manager", {
			folder: "all",
			recentDays: 7,
			limit: 1,
			cursor: aggregate.nextCursor ?? undefined,
		}),
	);
	expect(
		grouped.groups
			.map((group) => [
				group.subordinateId,
				group.messageCount,
				group.threadCount,
			])
			.sort(),
	).toEqual([
		["direct", 2, 2],
		["nested", 1, 1],
	]);
	const previous = await db.emailMessage.create({
		data: {
			threadId: nested.threadId,
			rfcMessageId: "old-same-thread@example.test",
			syncedByUserId: "nested",
			direction: "INBOUND",
			fromEmail: "buyer@customer.test",
			recipients: [],
			subject: "Old same thread",
			body: "Old only",
			snippet: "Old only",
			sentAt: new Date(Date.now() - 30 * 86_400_000),
			syncs: {
				create: {
					userId: "nested",
					source: "gmail",
					direction: "INBOUND",
					inbox: true,
				},
			},
		},
	});
	const countGroups = (
		input: Parameters<MailSubordinatesService["groups"]>[1],
	) =>
		as("manager", "mailSubordinates.groups", () =>
			service.groups("manager", input),
		);
	expect(
		(
			await countGroups({
				folder: "all",
				recentDays: 7,
				subordinateId: "nested",
			})
		).groups[0]?.messageCount,
	).toBe(1);
	expect(
		(
			await countGroups({
				folder: "all",
				recentDays: 90,
				subordinateId: "nested",
			})
		).groups[0]?.messageCount,
	).toBe(2);
	expect(
		(
			await countGroups({
				folder: "all",
				recentDays: 90,
				subordinateId: "nested",
			})
		).groups[0]?.threadCount,
	).toBe(1);
	expect(
		(
			await countGroups({
				folder: "all",
				recentDays: 7,
				after: new Date(Date.now() + 86_400_000).toISOString(),
			})
		).groups.every(
			(group) => group.messageCount === 0 && group.threadCount === 0,
		),
	).toBe(true);
	expect(
		(
			await countGroups({ folder: "all", recentDays: 7, q: "Old only" })
		).groups.every(
			(group) => group.messageCount === 0 && group.threadCount === 0,
		),
	).toBe(true);
	expect(
		(
			await countGroups({
				folder: "all",
				recentDays: 7,
				departmentId: child.id,
			})
		).groups.map((group) => group.subordinateId),
	).toEqual(["nested"]);
	expect(
		(
			await countGroups({
				folder: "all",
				recentDays: 7,
				q: "nested",
				keywordField: "subject",
			})
		).groups
			.map((group) => [
				group.subordinateId,
				group.messageCount,
				group.threadCount,
			])
			.sort(),
	).toEqual([
		["direct", 1, 1],
		["nested", 1, 1],
	]);
	const sharedId = (
		await db.emailMessage.findUniqueOrThrow({
			where: { rfcMessageId: "owned-nested@example.test" },
			select: { id: true },
		})
	).id;
	await db.mailPersonalState.create({
		data: {
			userId: "direct",
			messageId: sharedId,
			isRead: false,
			starred: false,
			deletedAt: new Date(),
		},
	});
	expect(
		(await countGroups({ folder: "all", recentDays: 7 })).groups
			.map((group) => [group.subordinateId, group.messageCount])
			.sort(),
	).toEqual([
		["direct", 1],
		["nested", 1],
	]);
	await db.mailPersonalState.delete({
		where: { userId_messageId: { userId: "direct", messageId: sharedId } },
	});
	await db.emailMessage.delete({ where: { id: previous.id } });
	await expect(
		countGroups({ folder: "all", recentDays: 7, subordinateId: "outsider" }),
	).rejects.toThrow("没有查看该下属邮件的权限");
	await expect(
		countGroups({ folder: "all", recentDays: 7, departmentId: other.id }),
	).rejects.toThrow("没有查看该部门邮件的权限");
	const departmentList = await as("manager", "mailSubordinates.threads", () =>
		service.threads("manager", { folder: "all", departmentId: child.id }),
	);
	expect(departmentList.threads.map((row) => row.id)).toEqual([
		nested.threadId,
	]);
	expect(members.departments.map((row) => row.id).sort()).toEqual(
		[parent.id, child.id].sort(),
	);
	await expect(
		as("manager", "mailSubordinates.threads", () =>
			service.threads("manager", { folder: "all", departmentId: other.id }),
		),
	).rejects.toThrow("没有查看该部门邮件的权限");
	const searchList = await as("manager", "mailSubordinates.threads", () =>
		service.threads("manager", {
			folder: "all",
			q: "nested",
			keywordField: "subject",
			from: "buyer@customer.test",
			attachmentFilter: "has",
			attachment: "nested.pdf",
		}),
	);
	expect(searchList.threads.map((row) => row.id)).toEqual([nested.threadId]);
	const linked = await db.company.create({
		data: {
			name: "Subordinate Search Customer",
			domain: "subordinate-company.test",
			ownerId: "nested",
		},
	});
	await db.emailThread.update({
		where: { id: nested.threadId },
		data: { companyId: linked.id },
	});
	const old = await message("old-customer", "nested");
	await db.emailThread.update({
		where: { id: old.threadId },
		data: { companyId: linked.id },
	});
	await db.emailMessage.updateMany({
		where: { threadId: old.threadId },
		data: { sentAt: new Date(Date.now() - 30 * 86_400_000) },
	});
	await db.emailMessage.updateMany({
		where: { threadId: nested.threadId },
		data: { systemTagIds: ["11"] },
	});
	expect(
		(
			await countGroups({
				folder: "all",
				recentDays: 7,
				systemTagIds: ["11"],
				attachmentFilter: "has",
				attachment: "nested.pdf",
			})
		).groups
			.map((group) => [group.subordinateId, group.messageCount])
			.sort(),
	).toEqual([
		["direct", 1],
		["nested", 1],
	]);
	await db.emailSendAttempt.create({
		data: {
			id: "nested-failed-attempt",
			userId: "nested",
			messageId: "owned-nested@example.test",
			outcome: "REJECTED",
			snapshot: {},
		},
	});
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", {
					folder: "all",
					systemTagIds: ["11"],
					sendState: "failed",
				}),
			)
		).threads.map((row) => row.id),
	).toEqual([nested.threadId]);
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", {
					folder: "all",
					companySearch: "Subordinate Search Customer",
				}),
			)
		).threads,
	).toEqual([]);
	await db.accessRole.update({
		where: { id: "manager-role" },
		data: {
			grants: [
				{ resource: "mail", action: "read", scope: "managed_department_tree" },
				{
					resource: "company",
					action: "read",
					scope: "managed_department_tree",
				},
			],
		},
	});
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", {
					folder: "all",
					recentDays: 7,
					companySearch: "subordinate-company",
				}),
			)
		).threads.map((row) => row.id),
	).toEqual([nested.threadId]);
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", {
					folder: "all",
					recentDays: 7,
					after: new Date(Date.now() + 86_400_000).toISOString(),
				}),
			)
		).threads,
	).toEqual([]);
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", {
					folder: "all",
					recentDays: 7,
					recentTimeZone: "Asia/Shanghai",
				}),
			)
		).threads
			.map((row) => row.id)
			.sort(),
	).toEqual([nested.threadId, direct.threadId].sort());

	const nestedAccount = await db.mailboxAccount.create({
		data: {
			userId: "nested",
			provider: "GMAIL",
			email: "nested-account@example.test",
		},
	});
	const directAccount = await db.mailboxAccount.create({
		data: {
			userId: "direct",
			provider: "GMAIL",
			email: "direct-account@example.test",
		},
	});
	const outsiderAccount = await db.mailboxAccount.create({
		data: {
			userId: "outsider",
			provider: "GMAIL",
			email: "outsider-account@example.test",
		},
	});
	await db.emailMessageSync.updateMany({
		where: { userId: "nested" },
		data: { mailboxAccountId: nestedAccount.id },
	});
	expect(
		(
			await countGroups({
				folder: "all",
				recentDays: 7,
				mailboxAccountIds: [nestedAccount.id],
			})
		).groups
			.map((group) => [group.subordinateId, group.messageCount])
			.sort(),
	).toEqual([
		["direct", 0],
		["nested", 1],
	]);
	expect(
		(
			await countGroups({
				folder: "all",
				recentDays: 7,
				mailboxAccountIds: [nestedAccount.id],
			})
		).groups.find((group) => group.subordinateId === "nested")
			?.mailboxAccountIds,
	).toEqual([nestedAccount.id]);
	await expect(
		countGroups({
			folder: "all",
			recentDays: 7,
			mailboxAccountIds: [outsiderAccount.id],
		}),
	).rejects.toThrow("Mailbox account not found");
	await db.emailMessageSync.updateMany({
		where: { userId: "direct" },
		data: { mailboxAccountId: directAccount.id },
	});
	await db.emailMessageSync.updateMany({
		where: { userId: "direct", message: { threadId: nested.threadId } },
		data: { direction: "OUTBOUND" },
	});
	const readableAccounts = await as(
		"manager",
		"mailSubordinates.accounts",
		() => service.accounts("manager", {}),
	);
	expect(readableAccounts.map((account) => account.id).sort()).toEqual(
		[nestedAccount.id, directAccount.id].sort(),
	);
	expect(
		(
			await as("manager", "mailSubordinates.accounts", () =>
				service.accounts("manager", { departmentId: child.id }),
			)
		).map((account) => account.id),
	).toEqual([nestedAccount.id]);
	const nestedBox = {
		folder: "all",
		q: "Thread nested",
		mailboxAccountIds: [nestedAccount.id],
	};
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", { ...nestedBox, mailDirection: "received" }),
			)
		).threads.map((row) => row.id),
	).toEqual([nested.threadId]);
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", { ...nestedBox, mailDirection: "sent" }),
			)
		).threads,
	).toEqual([]);
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", {
					...nestedBox,
					mailboxAccountIds: [directAccount.id],
					mailDirection: "sent",
				}),
			)
		).threads.map((row) => row.id),
	).toEqual([nested.threadId]);
	await expect(
		as("manager", "mailSubordinates.threads", () =>
			service.threads("manager", {
				folder: "all",
				mailboxAccountIds: [outsiderAccount.id],
			}),
		),
	).rejects.toThrow("Mailbox account not found");
	await expect(
		as("manager", "mailSubordinates.threads", () =>
			service.threads("manager", {
				folder: "all",
				departmentId: child.id,
				mailboxAccountIds: [directAccount.id],
			}),
		),
	).rejects.toThrow("Mailbox account not found");

	const native = await db.mailboxAccountFolder.create({
		data: {
			mailboxAccountId: nestedAccount.id,
			path: "Projects/Nested",
			kind: "OTHER",
		},
	});
	await db.mailboxAccountFolder.create({
		data: {
			mailboxAccountId: directAccount.id,
			path: "Projects/Direct",
			kind: "OTHER",
		},
	});
	await db.mailboxAccountFolder.create({
		data: {
			mailboxAccountId: outsiderAccount.id,
			path: "Private/Outside",
			kind: "OTHER",
		},
	});
	expect(
		(
			await as("manager", "mailSubordinates.folders", () =>
				service.folders("manager", {}),
			)
		)
			.map((folder) => folder.value)
			.sort(),
	).toEqual(["Projects/Direct", "Projects/Nested"]);
	expect(
		(
			await as("manager", "mailSubordinates.folders", () =>
				service.folders("manager", { mailboxAccountIds: [nestedAccount.id] }),
			)
		).map((folder) => folder.value),
	).toEqual(["Projects/Nested"]);
	await expect(
		as("manager", "mailSubordinates.folders", () =>
			service.folders("manager", { mailboxAccountIds: [outsiderAccount.id] }),
		),
	).rejects.toThrow("Mailbox account not found");
	await db.emailMessageSync.updateMany({
		where: { userId: "nested", message: { threadId: nested.threadId } },
		data: { folderId: native.id },
	});
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", {
					folder: "Projects/Nested",
					mailboxAccountIds: [nestedAccount.id],
				}),
			)
		).threads.map((row) => row.id),
	).toEqual([nested.threadId]);
	const sharedMessage = (
		await db.emailMessage.findUniqueOrThrow({
			where: { rfcMessageId: "owned-nested@example.test" },
		})
	).id;
	const nestedLabel = await db.mailLabel.create({
		data: { userId: "nested", name: "Nested priority" },
	});
	const directLabel = await db.mailLabel.create({
		data: { userId: "direct", name: "Direct followup" },
	});
	const outsideLabel = await db.mailLabel.create({
		data: { userId: "outsider", name: "Outside private" },
	});
	await db.mailLabelMessage.createMany({
		data: [
			{ userId: "nested", labelId: nestedLabel.id, messageId: sharedMessage },
			{ userId: "direct", labelId: directLabel.id, messageId: sharedMessage },
		],
	});
	const searchRows = async (
		input: Parameters<MailSubordinatesService["threads"]>[1],
	) =>
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", input),
			)
		).threads.map((row) => row.id);
	const labelRows = (input: Parameters<MailSubordinatesService["labels"]>[1]) =>
		as("manager", "mailSubordinates.labels", () =>
			service.labels("manager", input),
		);
	expect((await labelRows({})).map((row) => row.id).sort()).toEqual(
		[nestedLabel.id, directLabel.id].sort(),
	);
	expect(
		(await labelRows({ mailboxAccountIds: [nestedAccount.id] })).map(
			(row) => row.id,
		),
	).toEqual([nestedLabel.id]);
	await expect(labelRows({ subordinateId: "outsider" })).rejects.toThrow(
		"没有查看该下属邮件的权限",
	);
	await expect(
		labelRows({ mailboxAccountIds: [outsiderAccount.id] }),
	).rejects.toThrow("Mailbox account not found");
	expect(
		await searchRows({ folder: "all", labelIds: [nestedLabel.id] }),
	).toEqual([nested.threadId]);
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "direct",
			labelIds: [nestedLabel.id],
		}),
	).toEqual([]);
	expect(
		await searchRows({
			folder: "all",
			mailboxAccountIds: [directAccount.id],
			labelIds: [nestedLabel.id],
		}),
	).toEqual([]);
	expect(
		await searchRows({ folder: "all", labelIds: [outsideLabel.id] }),
	).toEqual([]);
	expect(
		await searchRows({
			folder: "all",
			labelIds: [nestedLabel.id, outsideLabel.id],
			labelMatch: "ANY",
		}),
	).toEqual([nested.threadId]);
	expect(
		await searchRows({
			folder: "all",
			labelIds: [nestedLabel.id, outsideLabel.id],
			labelMatch: "ALL",
		}),
	).toEqual([]);
	await db.mailPersonalState.createMany({
		data: [
			{
				userId: "nested",
				messageId: sharedMessage,
				pinned: true,
				isRead: false,
				starred: false,
			},
			{
				userId: "manager",
				messageId: sharedMessage,
				pinned: true,
				isRead: false,
				starred: false,
			},
		],
	});
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "nested",
			pinState: "pinned",
		}),
	).toEqual([nested.threadId]);
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "direct",
			pinState: "pinned",
		}),
	).toEqual([]);
	expect(
		await searchRows({
			folder: "all",
			mailboxAccountIds: [directAccount.id],
			pinState: "pinned",
		}),
	).toEqual([]);
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "nested",
			pinState: "unpinned",
			q: "Thread nested",
		}),
	).toEqual([]);
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "direct",
			pinState: "unpinned",
			q: "Thread nested",
		}),
	).toEqual([nested.threadId]);
	await db.mailPersonalState.deleteMany({
		where: { messageId: sharedMessage },
	});
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "nested",
			replyState: "replied",
			q: "Thread nested",
		}),
	).toEqual([]);
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "nested",
			replyState: "unreplied",
			q: "Thread nested",
		}),
	).toEqual([nested.threadId]);
	const reply = await db.emailMessage.create({
		data: {
			threadId: nested.threadId,
			rfcMessageId: "owned-search-reply@example.test",
			syncedByUserId: "nested",
			direction: "OUTBOUND",
			fromEmail: "nested@example.test",
			recipients: [],
			subject: "Reply",
			sentAt: new Date(),
			replyParentId: sharedMessage,
			syncs: {
				create: {
					userId: "nested",
					source: "gmail",
					direction: "OUTBOUND",
					providerSent: true,
					mailboxAccountId: nestedAccount.id,
				},
			},
		},
	});
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "nested",
			replyState: "replied",
			q: "Thread nested",
		}),
	).toEqual([nested.threadId]);
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "nested",
			replyState: "unreplied",
			q: "Thread nested",
		}),
	).toEqual([]);
	expect(
		await searchRows({
			folder: "all",
			subordinateId: "direct",
			replyState: "replied",
			q: "Thread nested",
		}),
	).toEqual([]);
	await db.emailMessage.delete({ where: { id: reply.id } });
	await db.mailPersonalState.createMany({
		data: [
			{
				userId: "nested",
				messageId: sharedMessage,
				isRead: true,
				starred: false,
				archivedAt: new Date(),
			},
			{
				userId: "direct",
				messageId: sharedMessage,
				isRead: false,
				starred: true,
				deletedAt: new Date(),
			},
		],
	});
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", { folder: "inbox", q: "Thread nested" }),
			)
		).threads,
	).toEqual([]);
	expect(
		(
			await as("manager", "mailSubordinates.threads", () =>
				service.threads("manager", {
					folder: "all",
					q: "Thread nested",
					mailboxAccountIds: [directAccount.id],
				}),
			)
		).threads,
	).toEqual([]);
	const eligible = await as("manager", "mailSubordinates.threads", () =>
		service.threads("manager", { folder: "all", q: "Thread nested" }),
	);
	expect(eligible.threads[0]?.subordinateId).toBe("nested");
	expect(eligible.threads[0]?.latest.isRead).toBe(true);
	expect(eligible.threads[0]?.latest.starred).toBe(false);
	await db.mailPersonalState.deleteMany({
		where: { messageId: sharedMessage },
	});

	const legacyBox = await db.mailboxAccount.create({
		data: {
			userId: "direct",
			provider: "ZOHO",
			email: "legacy-direct@example.test",
			legacyDefault: true,
		},
	});
	const legacyMailbox = await db.zohoMailbox.create({
		data: {
			userId: "direct",
			email: "legacy-direct@example.test",
			encryptedPassword: "owned-synthetic-only",
		},
	});
	await db.zohoMailboxFolder.create({
		data: {
			mailboxId: legacyMailbox.id,
			path: "Legacy/Notes",
			kind: "OTHER",
		},
	});
	expect(
		(
			await as("manager", "mailSubordinates.folders", () =>
				service.folders("manager", { mailboxAccountIds: [legacyBox.id] }),
			)
		).map((folder) => folder.value),
	).toEqual(["Legacy/Notes"]);

	const stale = await new AccessService(db).requestContext(
		"manager",
		"mailSubordinates.threads",
		false,
	);
	await db.accessMember.update({
		where: { userId: "manager" },
		data: { managedTeamIds: [] },
	});
	expect(await labelRows({})).toEqual([]);
	await expect(labelRows({ subordinateId: "nested" })).rejects.toThrow(
		"没有查看该下属邮件的权限",
	);
	if (!stale) throw Error("Scoped context required");
	expect(
		(
			await withAccess(stale, () =>
				service.threads("manager", { folder: "all" }),
			)
		).threads,
	).toEqual([]);
	await db.accessMember.update({
		where: { userId: "manager" },
		data: { managedTeamIds: [parent.id] },
	});

	const detail = await as("manager", "mailSubordinates.thread", () =>
		service.thread("manager", "nested", nested.threadId),
	);
	expect(detail.messages.map((row) => row.subject)).toEqual(["Thread nested"]);
	expect(detail.canManage).toBe(false);
	expect(detail.canReply).toBe(false);
	expect(detail.canDownload).toBe(false);
	await expect(
		as("manager", "mailSubordinates.thread", () =>
			service.thread("manager", "nested", outsider.threadId),
		),
	).rejects.toThrow();
	await expect(
		as("manager", "mailSubordinates.threads", () =>
			service.threads("manager", {
				subordinateId: "outsider",
				folder: "all",
				limit: 50,
			}),
		),
	).rejects.toThrow("没有查看该下属邮件的权限");
	await expect(
		as("manager", "google.thread", () =>
			conversations.thread(nested.threadId, "manager"),
		),
	).rejects.toThrow();

	await expect(
		service.attachmentContent("manager", "nested", nested.attachmentId, false),
	).rejects.toThrow("没有查看该下属邮件的权限");
	await expect(
		service.attachmentContent("manager", "nested", nested.attachmentId, true),
	).rejects.toThrow("没有查看该下属邮件的权限");
	await db.accessRole.update({
		where: { id: "manager-role" },
		data: {
			grants: [
				{ resource: "mail", action: "read", scope: "managed_department_tree" },
				{
					resource: "mail",
					action: "download",
					scope: "managed_department_tree",
				},
			],
		},
	});
	const file = await service.attachmentContent(
		"manager",
		"nested",
		nested.attachmentId,
		false,
	);
	expect(file.filename).toBe("nested.pdf");
	await expect(
		service.attachmentContent(
			"manager",
			"nested",
			outsider.attachmentId,
			false,
		),
	).rejects.toThrow("没有此附件的访问权限");

	const failureBefore = await db.emailMessage.count();
	const rejected = async (
		key: string,
		userId: string,
		senderAccountId: string,
	) =>
		db.emailSendAttempt.create({
			data: {
				id: `rejected-${key}`,
				userId,
				senderAccountId,
				messageId: `rejected-${key}@example.test`,
				outcome: "REJECTED",
				fromEmail: `${userId}-account@example.test`,
				startedAt: new Date("2026-10-12T12:00:00.000Z"),
				snapshot: {
					to: [{ email: "buyer@example.test", name: "Buyer" }],
					cc: [],
					bcc: [],
					subject: `Rejected ${key}`,
					body: "Unsaved quote attachment",
					threadId: null,
					inReplyTo: null,
					references: null,
					senderOwnerId: userId,
					senderAccountId,
				},
				attachments: {
					create: {
						filename: "offer.pdf",
						mimeType: "application/pdf",
						size: 3,
						content: Buffer.from("pdf"),
					},
				},
			},
		});
	await rejected("nested", "nested", nestedAccount.id);
	await rejected("direct", "direct", directAccount.id);
	await rejected("outsider", "outsider", outsiderAccount.id);
	const chainedFailure = await rejected("chained", "nested", nestedAccount.id);
	await db.emailSendAttempt.update({
		where: { id: chainedFailure.id },
		data: {
			senderAccountId: outsiderAccount.id,
			snapshot: {
				to: [{ email: "buyer@example.test", name: "Buyer" }],
				cc: [],
				bcc: [],
				subject: "Hidden shared draft",
				body: "Outside manager scope",
				threadId: null,
				inReplyTo: null,
				references: null,
				senderOwnerId: "outsider",
				senderAccountId: outsiderAccount.id,
			},
		},
	});
	const chainedAttachment =
		await db.emailSendAttemptAttachment.findFirstOrThrow({
			where: { attemptId: chainedFailure.id },
			select: { id: true },
		});
	await expect(
		as("manager", "mailSubordinates.failure", () =>
			service.failureAttachment(
				"manager",
				"nested",
				chainedFailure.id,
				chainedAttachment.id,
			),
		),
	).rejects.toThrow("没有此附件的访问权限");
	const firstFailure = await as("manager", "mailSubordinates.failures", () =>
		service.failures("manager", { folder: "all", limit: 1 }),
	);
	expect(firstFailure.items.map((row) => row.id)).toEqual(["rejected-nested"]);
	expect(firstFailure.nextCursor).not.toBeNull();
	const secondFailure = await as("manager", "mailSubordinates.failures", () =>
		service.failures("manager", {
			folder: "all",
			limit: 1,
			cursor: firstFailure.nextCursor!,
		}),
	);
	expect(secondFailure.items.map((row) => row.id)).toEqual(["rejected-direct"]);
	expect(secondFailure.nextCursor).toBeNull();
	const selectedFailure = await as("manager", "mailSubordinates.failures", () =>
		service.failures("manager", {
			departmentId: child.id,
			folder: "sent",
			q: "quote",
			keywordField: "body",
			attachmentFilter: "has",
			attachment: "offer",
			address: "buyer@example.test",
			addressMatch: "ANY",
			mailboxAccountIds: [nestedAccount.id],
		}),
	);
	expect(selectedFailure.items.map((row) => row.id)).toEqual([
		"rejected-nested",
	]);
	const failedDetail = await as("manager", "mailSubordinates.failure", () =>
		service.failure("manager", "nested", "rejected-nested"),
	);
	for (const filter of [
		{ labelIds: [nestedLabel.id] },
		{ pinState: "pinned" as const },
		{ replyState: "replied" as const },
	]) {
		expect(
			(
				await as("manager", "mailSubordinates.failures", () =>
					service.failures("manager", { folder: "all", ...filter }),
				)
			).items,
		).toEqual([]);
	}
	expect(failedDetail.body).toBe("Unsaved quote attachment");
	expect(failedDetail.canReply).toBe(false);
	expect(failedDetail.canManage).toBe(false);
	const failureFile = await service.failureAttachment(
		"manager",
		"nested",
		failedDetail.id,
		failedDetail.attachments[0]!.id,
	);
	expect(Buffer.from(failureFile.content).toString()).toBe("pdf");
	await expect(
		as("manager", "mailSubordinates.failure", () =>
			service.failure("manager", "nested", "rejected-outsider"),
		),
	).rejects.toThrow();
	await expect(
		as("manager", "mailSubordinates.failures", () =>
			service.failures("manager", {
				folder: "all",
				mailboxAccountIds: [outsiderAccount.id],
			}),
		),
	).rejects.toThrow("Mailbox account not found");
	expect(
		(
			await as("manager", "mailSubordinates.failures", () =>
				service.failures("manager", { folder: "inbox" }),
			)
		).items,
	).toEqual([]);
	expect(
		(
			await as("manager", "mailSubordinates.failures", () =>
				service.failures("manager", {
					folder: "all",
					from: "buyer@example.test",
					to: "buyer@example.test",
					addressMatch: "ALL",
				}),
			)
		).items,
	).toEqual([]);
	expect(await db.emailMessage.count()).toBe(failureBefore);
	await db.accessRole.update({
		where: { id: "manager-role" },
		data: {
			grants: [
				{ resource: "mail", action: "read", scope: "managed_department_tree" },
			],
		},
	});
	await expect(
		as("manager", "mailSubordinates.failure", () =>
			service.failureAttachment(
				"manager",
				"nested",
				failedDetail.id,
				failedDetail.attachments[0]!.id,
			),
		),
	).rejects.toThrow();
	await db.user.update({
		where: { id: "nested" },
		data: { disabledAt: new Date() },
	});
	await expect(
		countGroups({ folder: "all", recentDays: 7, subordinateId: "nested" }),
	).rejects.toThrow("没有查看该下属邮件的权限");
	expect(
		(await countGroups({ folder: "all", recentDays: 7 })).groups.map(
			(group) => group.subordinateId,
		),
	).toEqual(["direct"]);
	await expect(
		as("manager", "mailSubordinates.failure", () =>
			service.failure("manager", "nested", "rejected-nested"),
		),
	).rejects.toThrow();
	expect(
		(
			await as("manager", "mailSubordinates.failures", () =>
				service.failures("manager", { folder: "all" }),
			)
		).items.map((row) => row.id),
	).toEqual(["rejected-direct"]);
	await db.user.update({ where: { id: "nested" }, data: { disabledAt: null } });

	const peerMembers = await as("peer", "mailSubordinates.members", () =>
		service.members("peer"),
	);
	expect(peerMembers.members).toEqual([]);
	await expect(
		as("peer", "mailSubordinates.threads", () =>
			service.threads("peer", {
				subordinateId: "outsider",
				folder: "all",
				limit: 50,
			}),
		),
	).rejects.toThrow("没有查看该下属邮件的权限");

	await db.user.update({
		where: { id: "nested" },
		data: { disabledAt: new Date() },
	});
	await expect(
		as("manager", "mailSubordinates.threads", () =>
			service.threads("manager", {
				subordinateId: "nested",
				folder: "all",
				limit: 50,
			}),
		),
	).rejects.toThrow("没有查看该下属邮件的权限");

	await db.accessPolicy.update({
		where: { id: WORKSPACE_ID },
		data: { enabled: false },
	});
	expect((await service.members("manager")).members).toEqual([]);
}, 30_000);
