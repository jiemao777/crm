import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import {
	organizationSearchInput,
	organizeMailInput,
	saveMailBlacklistInput,
	saveMailFolderInput,
	saveMailLabelInput,
	saveMailRuleInput,
} from "../src/mail-organization/mail-organization.contracts";
import { MailOrganizationService } from "../src/mail-organization/mail-organization.service";

const dedicated = (() => {
	try {
		const address = new URL(process.env.DATABASE_URL ?? "");
		return (
			address.hostname === "127.0.0.1" &&
			address.port === "55441" &&
			/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
		);
	} catch {
		return false;
	}
})();
const run = `mail-organization-${randomUUID()}`;
const userId = `${run}-owner`;
const otherId = `${run}-other`;
const users = [userId, otherId];
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const service = new MailOrganizationService(guarded, access);
const threads: string[] = [];
let accountId = "";
let otherAccountId = "";
let secondAccountId = "";
let createdWorkspace = false;

async function acting<T>(actor: string, operation: () => Promise<T>) {
	const context = await access.requestContext(
		actor,
		"mailOrganization.organize",
		true,
	);
	return context ? withAccess(context, operation) : operation();
}
async function incoming(
	overrides: {
		fromEmail?: string;
		subject?: string;
		recipients?: { email: string; kind: string; name?: string }[];
		owner?: string;
		direction?: "INBOUND" | "OUTBOUND";
		account?: string;
		sentAt?: Date;
	} = {},
) {
	const owner = overrides.owner ?? userId;
	const id = `${run}-${randomUUID()}`;
	const sentAt = overrides.sentAt ?? new Date();
	const thread = await db.emailThread.create({
		data: {
			id,
			rootMessageId: id,
			firstMessageAt: sentAt,
			lastMessageAt: sentAt,
			messages: {
				create: {
					rfcMessageId: `${id}@example.test`,
					syncedByUserId: owner,
					direction: overrides.direction ?? "INBOUND",
					fromEmail: overrides.fromEmail ?? "buyer@example.test",
					subject: overrides.subject ?? run,
					body: "Synthetic organization fixture",
					recipients: overrides.recipients ?? [
						{ kind: "to", email: "SALES@ACME.test", name: "Sales" },
					],
					sentAt,
					syncs: {
						create: {
							userId: owner,
							source: "fixture",
							mailboxAccountId:
								overrides.account ??
								(owner === userId ? accountId : otherAccountId),
						},
					},
				},
			},
		},
		include: { messages: true },
	});
	threads.push(thread.id);
	const message = thread.messages[0];
	if (!message) throw new Error("Message fixture missing");
	return message;
}
async function folder(name: string, parentId: string | null = null) {
	return acting(userId, () =>
		service.saveFolder(userId, saveMailFolderInput.parse({ name, parentId })),
	);
}
async function label(name: string) {
	return acting(userId, () =>
		service.saveLabel(userId, saveMailLabelInput.parse({ name })),
	);
}
async function rule(input: Record<string, unknown>) {
	const value = saveMailRuleInput.parse({
		name: run,
		direction: "INCOMING",
		conditions: [{ field: "subject", operator: "exact", value: run }],
		actions: [{ type: "read" }],
		...input,
	});
	return acting(userId, () => service.saveRule(userId, value));
}
async function resetFixtures() {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	await db.mailRule.deleteMany({ where: { userId: { in: users } } });
	await db.mailBlacklist.deleteMany({ where: { userId: { in: users } } });
	await db.mailFolder.deleteMany({ where: { userId: { in: users } } });
	await db.mailLabel.deleteMany({ where: { userId: { in: users } } });
}
beforeAll(async () => {
	if (!dedicated) return;
	createdWorkspace = !(await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
	}));
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, name: run, slug: run, createdAt: new Date() },
		update: {},
	});
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "owner",
				createdAt: new Date(),
			},
		});
	}
	accountId = (
		await db.mailboxAccount.create({
			data: { userId, provider: "zoho", email: `${run}@example.test` },
		})
	).id;
	secondAccountId = (
		await db.mailboxAccount.create({
			data: { userId, provider: "zoho", email: `${run}-second@example.test` },
		})
	).id;
	otherAccountId = (
		await db.mailboxAccount.create({
			data: {
				userId: otherId,
				provider: "zoho",
				email: `${run}-other@example.test`,
			},
		})
	).id;
}, 30000);
beforeEach(async () => {
	if (dedicated) await resetFixtures();
});
afterAll(async () => {
	if (!dedicated) return;
	await resetFixtures();
	await db.accessMailboxGrant.deleteMany({
		where: { OR: [{ ownerId: { in: users } }, { recipientId: { in: users } }] },
	});
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	if (
		createdWorkspace &&
		(await db.member.count({ where: { organizationId: WORKSPACE_ID } })) === 0
	)
		await db.organization.delete({ where: { id: WORKSPACE_ID } });
	await db.$disconnect();
}, 30000);

describe.skipIf(!dedicated)("personal mail organization execution", () => {
	it("rejects foreign settings and accounts, stale versions and cyclic subfolders", async () => {
		const parent = await folder("Parent");
		const child = await folder("Child", parent.id);
		await expect(
			acting(userId, () =>
				service.saveFolder(
					userId,
					saveMailFolderInput.parse({
						id: parent.id,
						name: parent.name,
						parentId: child.id,
						version: parent.version,
					}),
				),
			),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			acting(otherId, () =>
				service.saveFolder(
					otherId,
					saveMailFolderInput.parse({
						id: parent.id,
						name: "Foreign",
						version: parent.version,
					}),
				),
			),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			acting(userId, () =>
				service.saveFolder(
					userId,
					saveMailFolderInput.parse({
						name: "Foreign account",
						mailboxAccountId: otherAccountId,
					}),
				),
			),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			acting(userId, () =>
				service.saveFolder(
					userId,
					saveMailFolderInput.parse({
						id: parent.id,
						name: "Stale",
						version: parent.version + 1,
					}),
				),
			),
		).rejects.toBeInstanceOf(ConflictException);
		const message = await incoming();
		await acting(userId, () =>
			service.organize(
				userId,
				organizeMailInput.parse({
					messageIds: [message.id],
					folderId: parent.id,
				}),
			),
		);
		await acting(userId, () =>
			service.remove(userId, {
				kind: "folder",
				id: parent.id,
				version: parent.version,
			}),
		);
		expect(
			(await db.mailFolder.findUniqueOrThrow({ where: { id: child.id } }))
				.parentId,
		).toBeNull();
		expect(
			(
				await db.mailPersonalState.findUniqueOrThrow({
					where: { userId_messageId: { userId, messageId: message.id } },
				})
			).folderId,
		).toBeNull();
	});
	it("writes multiple personal labels, removes them and cascades label deletion", async () => {
		const message = await incoming();
		const foreign = await incoming({ owner: otherId });
		const one = await label("One");
		const two = await label("Two");
		await acting(userId, () =>
			service.organize(
				userId,
				organizeMailInput.parse({
					messageIds: [message.id],
					addLabelIds: [one.id, two.id],
				}),
			),
		);
		expect(
			await db.mailLabelMessage.count({
				where: { userId, messageId: message.id },
			}),
		).toBe(2);
		await expect(
			acting(userId, () =>
				service.organize(
					userId,
					organizeMailInput.parse({
						messageIds: [foreign.id],
						addLabelIds: [one.id],
					}),
				),
			),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			acting(otherId, () =>
				service.organize(
					otherId,
					organizeMailInput.parse({
						messageIds: [foreign.id],
						addLabelIds: [one.id],
					}),
				),
			),
		).rejects.toBeInstanceOf(NotFoundException);
		await acting(userId, () =>
			service.organize(
				userId,
				organizeMailInput.parse({
					messageIds: [message.id],
					removeLabelIds: [one.id],
				}),
			),
		);
		await acting(userId, () =>
			service.remove(userId, {
				kind: "label",
				id: two.id,
				version: two.version,
			}),
		);
		expect(
			await db.mailLabelMessage.count({
				where: { userId, messageId: message.id },
			}),
		).toBe(0);
	});
	it("executes incoming priority and stop actions without changing the provider message", async () => {
		const destination = await folder("Buyers");
		const tag = await label("Urgent");
		const first = await rule({
			name: "First",
			priority: 10,
			actions: [
				{ type: "read" },
				{ type: "folder", folderId: destination.id },
				{ type: "label", labelId: tag.id },
			],
		});
		const stopping = await rule({
			name: "Stop",
			priority: 20,
			actions: [{ type: "unread" }, { type: "star" }],
			stopProcessing: true,
		});
		await rule({
			name: "Must not run",
			priority: 30,
			actions: [{ type: "trash" }],
		});
		const message = await incoming();
		const result = await acting(userId, () =>
			service.applyForIncoming(userId, message.id, accountId),
		);
		expect(result.matchedRuleIds).toEqual([first.id, stopping.id]);
		const state = await db.mailPersonalState.findUniqueOrThrow({
			where: { userId_messageId: { userId, messageId: message.id } },
		});
		expect(state).toMatchObject({
			isRead: false,
			starred: true,
			folderId: destination.id,
			deletedAt: null,
		});
		expect(
			await db.mailLabelMessage.count({
				where: { userId, messageId: message.id, labelId: tag.id },
			}),
		).toBe(1);
		expect(
			await db.emailMessage.findUniqueOrThrow({ where: { id: message.id } }),
		).toMatchObject({ isRead: false, starred: false, deletedAt: null });
	});
	it("keeps account-specific rules and blacklist out of other account copies", async () => {
		await rule({ mailboxAccountId: accountId, actions: [{ type: "star" }] });
		await acting(userId, () =>
			service.saveBlacklist(
				userId,
				saveMailBlacklistInput.parse({
					kind: "ADDRESS",
					value: "buyer@example.test",
					mailboxAccountId: accountId,
				}),
			),
		);
		const message = await incoming({ account: secondAccountId });
		expect(
			await acting(userId, () =>
				service.applyForIncoming(userId, message.id, secondAccountId),
			),
		).toEqual({
			blacklisted: false,
			notificationsMuted: false,
			matchedRuleIds: [],
		});
		expect(
			await db.mailPersonalState.count({
				where: { userId, messageId: message.id },
			}),
		).toBe(0);
	});
	it("blacklists address/domain into personal trash, mutes notifications and skips rules", async () => {
		await rule({ actions: [{ type: "read" }] });
		await acting(userId, () =>
			service.saveBlacklist(
				userId,
				saveMailBlacklistInput.parse({
					kind: "DOMAIN",
					value: "@Blocked.test",
				}),
			),
		);
		const message = await incoming({ fromEmail: "spam@child.blocked.test" });
		expect(
			await acting(userId, () =>
				service.applyForIncoming(userId, message.id, accountId),
			),
		).toEqual({
			blacklisted: true,
			notificationsMuted: true,
			matchedRuleIds: [],
		});
		const state = await db.mailPersonalState.findUniqueOrThrow({
			where: { userId_messageId: { userId, messageId: message.id } },
		});
		expect(state.deletedAt).not.toBeNull();
		expect(state.notificationsMuted).toBe(true);
		expect(
			(await db.emailMessage.findUniqueOrThrow({ where: { id: message.id } }))
				.deletedAt,
		).toBeNull();
	});
	it("executes outgoing recipient rules after successful send record creation", async () => {
		const outgoing = await rule({
			direction: "OUTGOING",
			conditions: [{ field: "to", operator: "contains", value: "acme" }],
			actions: [{ type: "archive" }, { type: "mute" }],
		});
		const message = await incoming({ direction: "OUTBOUND" });
		const result = await acting(userId, () =>
			service.applyForOutgoing(userId, message.id, accountId),
		);
		expect(result).toEqual({
			blacklisted: false,
			notificationsMuted: true,
			matchedRuleIds: [outgoing.id],
		});
		expect(
			(
				await db.mailPersonalState.findUniqueOrThrow({
					where: { userId_messageId: { userId, messageId: message.id } },
				})
			).archivedAt,
		).not.toBeNull();
	});
	it("searches ALL/ANY conditions with recipient JSON substring and exact matching", async () => {
		const one = await incoming({ subject: `${run} Alpha` });
		const two = await incoming({
			subject: `${run} Beta`,
			recipients: [{ kind: "cc", email: "other@example.test" }],
		});
		await incoming({ owner: otherId, subject: `${run} Alpha` });
		const conditions = [
			{ field: "subject", operator: "exact", value: `${run} Alpha` },
			{ field: "to", operator: "contains", value: "acme" },
		];
		const all = await acting(userId, () =>
			service.search(
				userId,
				organizationSearchInput.parse({ match: "ALL", conditions }),
			),
		);
		expect(all.items.map((row) => row.id)).toEqual([one.id]);
		const any = await acting(userId, () =>
			service.search(
				userId,
				organizationSearchInput.parse({
					match: "ANY",
					conditions: [
						{ field: "subject", operator: "exact", value: `${run} Beta` },
						{ field: "to", operator: "exact", value: "sales@acme.TEST" },
					],
				}),
			),
		);
		expect(new Set(any.items.map((row) => row.id))).toEqual(
			new Set([one.id, two.id]),
		);
	});
	it("searches a folder subtree, account and ALL/ANY personal labels", async () => {
		const parent = await folder("Parent");
		const child = await folder("Child", parent.id);
		const one = await label("One");
		const two = await label("Two");
		const message = await incoming();
		await acting(userId, () =>
			service.organize(
				userId,
				organizeMailInput.parse({
					messageIds: [message.id],
					folderId: child.id,
					addLabelIds: [one.id, two.id],
				}),
			),
		);
		const input = organizationSearchInput.parse({
			folderId: parent.id,
			mailboxAccountId: accountId,
			labelIds: [one.id, two.id],
			labelMatch: "ALL",
		});
		expect(
			(await acting(userId, () => service.search(userId, input))).items.map(
				(row) => row.id,
			),
		).toEqual([message.id]);
		expect(
			(
				await acting(userId, () =>
					service.search(userId, { ...input, includeSubfolders: false }),
				)
			).items,
		).toHaveLength(0);
		expect(
			(
				await acting(userId, () =>
					service.search(userId, {
						...input,
						mailboxAccountId: secondAccountId,
					}),
				)
			).items,
		).toHaveLength(0);
		await acting(userId, () =>
			service.organize(
				userId,
				organizeMailInput.parse({
					messageIds: [message.id],
					removeLabelIds: [two.id],
				}),
			),
		);
		expect(
			(await acting(userId, () => service.search(userId, input))).items,
		).toHaveLength(0);
		expect(
			(
				await acting(userId, () =>
					service.search(userId, { ...input, labelMatch: "ANY" }),
				)
			).items.map((row) => row.id),
		).toEqual([message.id]);
	});
	it("keeps pagination accurate across 500-candidate scans without leaking private matches", async () => {
		const time = new Date("2026-10-08T10:00:00Z");
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: `${run}-pagination`,
				firstMessageAt: time,
				lastMessageAt: time,
			},
		});
		threads.push(thread.id);
		await db.emailMessage.createMany({
			data: Array.from({ length: 505 }, (_, index) => ({
				id: `${run}-scan-${String(index).padStart(4, "0")}`,
				threadId: thread.id,
				rfcMessageId: `${run}-scan-${index}@example.test`,
				syncedByUserId: userId,
				fromEmail: "buyer@example.test",
				direction: "INBOUND" as const,
				recipients: [
					{
						kind: "to",
						email: index < 3 ? "needle@match.test" : "nope@example.test",
					},
				],
				subject: run,
				sentAt: time,
			})),
		});
		await incoming({
			owner: otherId,
			recipients: [{ kind: "to", email: "needle@match.test" }],
			sentAt: time,
		});
		const input = organizationSearchInput.parse({
			limit: 2,
			conditions: [{ field: "to", operator: "contains", value: "needle" }],
		});
		const first = await acting(userId, () => service.search(userId, input));
		expect(first.items.map((row) => row.id)).toEqual([
			`${run}-scan-0002`,
			`${run}-scan-0001`,
		]);
		expect(first.nextCursor).not.toBeNull();
		if (!first.nextCursor) throw new Error("Cursor missing");
		const cursor = first.nextCursor;
		const second = await acting(userId, () =>
			service.search(userId, { ...input, cursor }),
		);
		expect(second.items.map((row) => row.id)).toEqual([`${run}-scan-0000`]);
		expect(second.nextCursor).toBeNull();
	}, 30000);
});
