import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { ImapFlow } from "imapflow";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import type { GmailMessage, LabelList } from "../src/google/gmail.client";
import { GmailSyncService } from "../src/google/gmail-sync.service";
import { SyncStateService } from "../src/google/sync-state.service";
import { MailIngestionService } from "../src/mail/mail-ingestion.service";
import { countMailFolders } from "../src/mail/mail-list";
import { mailFolderWhere } from "../src/mail/mail-search";
import type { ZohoCredentialsService } from "../src/zoho/zoho-credentials.service";
import { ZohoMailService } from "../src/zoho/zoho-mail.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned provider deletion database required");

const scoped = accessDatabase(db);
const ingestion = new MailIngestionService(
	scoped,
	new ActivityStampService(scoped),
	{ mailReceived: async () => {} } as never,
);

function raw(id: string, subject: string) {
	return Buffer.from(
		[
			"From: Buyer <buyer@buyer.example.test>",
			"To: Owner <owner@example.test>",
			"Date: Mon, 12 Oct 2026 08:00:00 +0000",
			`Message-ID: <${id}@buyer.example.test>`,
			`Subject: ${subject}`,
			"Content-Type: text/plain; charset=utf-8",
			"",
			`${subject} body`,
		].join("\r\n"),
	);
}

type Server = {
	uidValidity: bigint;
	messages: Map<number, Buffer>;
	listFails: boolean;
	headerSearches: string[];
};

function imap(server: Server) {
	return {
		mailboxOpen: async () => ({
			uidValidity: server.uidValidity,
			uidNext: Math.max(0, ...server.messages.keys()) + 1,
		}),
		search: async (query: {
			uid?: string;
			header?: Record<string, string>;
		}) => {
			if (query.header) {
				const id = query.header["message-id"] ?? "";
				server.headerSearches.push(id);
				return [...server.messages]
					.filter(([, source]) => source.toString().toLowerCase().includes(id))
					.map(([uid]) => uid);
			}
			const [from, to] = (query.uid ?? "").split(":");
			const low = Number(from);
			const high = to === "*" ? Number.POSITIVE_INFINITY : Number(to);
			if (server.listFails && to !== "*") return false;
			return [...server.messages.keys()]
				.filter((uid) => uid >= low && uid <= high)
				.sort((a, b) => a - b);
		},
		fetch: async function* (ids: number[]) {
			for (const uid of ids) {
				const source = server.messages.get(uid);
				if (!source) continue;
				yield {
					uid,
					flags: new Set<string>(),
					size: source.length,
					internalDate: new Date("2026-10-12T08:00:00.000Z"),
					source,
				};
			}
		},
	} as unknown as ImapFlow;
}

test("mapped legacy Zoho copies reconcile only their exact legacy folder source", async () => {
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			name: "Provider state",
			slug: "provider-state",
			createdAt: new Date(),
		},
		update: {},
	});
	const userId = "legacy-reconcile-owner";
	await db.user.create({
		data: { id: userId, name: userId, email: `${userId}@example.test` },
	});
	await db.member.create({
		data: {
			id: userId,
			userId,
			organizationId: WORKSPACE_ID,
			role: "owner",
			createdAt: new Date(),
		},
	});
	const mailbox = await db.zohoMailbox.create({
		data: {
			userId,
			email: `${userId}@example.test`,
			host: "imap.invalid",
			encryptedPassword: "synthetic",
		},
	});
	const account = await db.mailboxAccount.create({
		data: {
			userId,
			provider: "ZOHO",
			email: mailbox.email,
			legacyDefault: true,
			legacyZohoMailboxId: mailbox.id,
		},
	});
	const folder = await db.zohoMailboxFolder.create({
		data: {
			mailboxId: mailbox.id,
			kind: "INBOX",
			path: "INBOX",
			uidValidity: "7",
			lastUid: 10,
		},
	});
	const sent = await db.zohoMailboxFolder.create({
		data: {
			mailboxId: mailbox.id,
			kind: "SENT",
			path: "Sent",
			uidValidity: "7",
			lastUid: 10,
		},
	});
	const service = new ZohoMailService(
		db,
		{} as ZohoCredentialsService,
		ingestion,
	);
	const server: Server = {
		uidValidity: 7n,
		messages: new Map([[11, raw("legacy-reconcile", "Legacy reconciliation")]]),
		listFails: false,
		headerSearches: [],
	};
	const session = await ingestion.forMailbox({
		source: "zoho",
		userId,
		mailboxAddress: mailbox.email,
		autoCreate: false,
		mailboxAccountId: account.id,
		legacyFolderIds: true,
	});
	const run = async () =>
		Reflect.get(service, "syncFolder").call(
			service,
			imap(server),
			mailbox,
			await db.zohoMailboxFolder.findUniqueOrThrow({
				where: { id: folder.id },
			}),
			session,
			undefined,
			account.id,
		);
	expect(await run()).toBe(1);
	const source = `zoho:${account.id}:${folder.id}`;
	const copy = () =>
		db.emailMessageSync.findFirstOrThrow({ where: { userId, source } });
	const original = await copy();
	expect(original.folderId).toBeNull();
	expect(original.providerMessageId).toBe("11");
	expect(original.mailboxAccountId).toBe(account.id);
	expect(
		await db.emailMessageFolder.count({
			where: { messageId: original.messageId, folderId: folder.id },
		}),
	).toBe(1);
	const sibling = await db.emailMessageSync.create({
		data: {
			messageId: original.messageId,
			userId,
			source: `zoho:${account.id}:${sent.id}`,
			mailboxAccountId: account.id,
			providerMessageId: "11",
			direction: "OUTBOUND",
		},
	});
	const ambiguous = await db.emailMessageSync.create({
		data: {
			messageId: original.messageId,
			userId,
			source: "zoho",
			providerMessageId: "11",
			direction: "INBOUND",
			inbox: true,
		},
	});
	server.messages.clear();
	expect(await run()).toBe(0);
	expect((await copy()).providerMissingAt).not.toBeNull();
	expect((await copy()).providerDeletedAt).toBeNull();
	server.listFails = true;
	expect(await run()).toBe(0);
	expect((await copy()).providerDeletedAt).toBeNull();
	server.listFails = false;
	expect(await run()).toBe(0);
	expect((await copy()).providerDeletedAt).not.toBeNull();
	expect((await copy()).inbox).toBe(false);
	expect(
		(await db.emailMessageSync.findUniqueOrThrow({ where: { id: sibling.id } }))
			.providerDeletedAt,
	).toBeNull();
	expect(
		(
			await db.emailMessageSync.findUniqueOrThrow({
				where: { id: ambiguous.id },
			})
		).providerMissingAt,
	).toBeNull();
	server.messages.set(
		12,
		raw("legacy-reconcile", "Legacy reconciliation restored"),
	);
	expect(await run()).toBe(0);
	expect((await copy()).id).toBe(original.id);
	expect((await copy()).providerDeletedAt).toBeNull();
	expect((await copy()).providerMessageId).toBe("12");
	expect((await copy()).providerMissingAt).toBeNull();
	expect((await copy()).inbox).toBe(true);
	expect(
		(await db.zohoMailboxFolder.findUniqueOrThrow({ where: { id: folder.id } }))
			.lastUid,
	).toBe(12);
	expect(
		await db.emailMessage.count({ where: { id: original.messageId } }),
	).toBe(1);
	server.messages.set(13, raw("legacy-reconcile", "Legacy duplicate"));
	expect(await run()).toBe(0);
	expect((await copy()).providerMessageId).toBe("13");
	server.messages.delete(13);
	expect(await run()).toBe(0);
	expect((await copy()).providerMissingAt).not.toBeNull();
	expect(await run()).toBe(0);
	expect((await copy()).providerMessageId).toBe("12");
	expect((await copy()).providerMissingAt).toBeNull();
	expect((await copy()).providerDeletedAt).toBeNull();
	server.uidValidity = 9n;
	await expect(run()).rejects.toThrow("UIDVALIDITY");
	expect((await copy()).providerMessageId).toBe("12");
	server.uidValidity = 7n;
	server.messages.clear();
	Reflect.set(service, "credentials", {
		isConfigured: () => true,
		decrypt: () => "synthetic",
	});
	Reflect.set(service, "client", () => ({
		...imap(server),
		connect: async () => {},
		usable: true,
		logout: async () => {},
		close: () => {},
	}));
	const productionRun = async () =>
		service.sync({
			...(await db.zohoMailbox.findUniqueOrThrow({
				where: { id: mailbox.id },
			})),
			folders: [
				await db.zohoMailboxFolder.findUniqueOrThrow({
					where: { id: folder.id },
				}),
			],
		});
	expect((await productionRun()).status).toBe("synced");
	expect((await copy()).providerMissingAt).not.toBeNull();
	server.messages.set(12, raw("legacy-reconcile", "Legacy returned"));
	expect((await productionRun()).status).toBe("synced");
	expect((await copy()).providerMissingAt).toBeNull();
	expect((await copy()).providerDeletedAt).toBeNull();
	const message = await db.emailMessage.findUniqueOrThrow({
		where: { id: original.messageId },
		select: { threadId: true },
	});
	await db.emailThread.delete({ where: { id: message.threadId } });
	await db.user.delete({ where: { id: userId } });
});

test("Zoho folder reconciliation confirms deletions, repoints duplicates and restores moved mail", async () => {
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			name: "Provider deletion",
			slug: "provider-deletion",
			createdAt: new Date(),
		},
	});
	for (const id of ["zoho-owner", "zoho-other"]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === "zoho-owner" ? "owner" : "member",
				createdAt: new Date(),
			},
		});
	}
	const accounts = new Map<
		string,
		{ id: string; inbox: string; sent: string }
	>();
	for (const userId of ["zoho-owner", "zoho-other"]) {
		const account = await db.mailboxAccount.create({
			data: {
				userId,
				provider: "ZOHO",
				email: `${userId}@example.test`,
				imapHost: "imap.invalid",
				encryptedPassword: "fixture-placeholder",
			},
		});
		const inbox = await db.mailboxAccountFolder.create({
			data: {
				mailboxAccountId: account.id,
				kind: "INBOX",
				path: "INBOX",
				uidValidity: "7",
				lastUid: 0,
			},
		});
		const sent = await db.mailboxAccountFolder.create({
			data: {
				mailboxAccountId: account.id,
				kind: "SENT",
				path: "Sent",
				uidValidity: "7",
				lastUid: 0,
			},
		});
		accounts.set(userId, { id: account.id, inbox: inbox.id, sent: sent.id });
	}
	const service = new ZohoMailService(
		db,
		{} as ZohoCredentialsService,
		ingestion,
	);
	Reflect.get(service, "logger").warn = () => {};
	const syncFolder = (
		userId: string,
		folderId: string,
		server: Server,
	): Promise<number> =>
		(async () => {
			const account = accounts.get(userId);
			if (!account) throw Error("Missing account");
			const folder = await db.mailboxAccountFolder.findUniqueOrThrow({
				where: { id: folderId },
			});
			const session = await ingestion.forMailbox({
				source: "zoho",
				userId,
				mailboxAddress: `${userId}@example.test`,
				autoCreate: false,
				mailboxAccountId: account.id,
			});
			return (
				service as unknown as {
					syncFolder(
						client: ImapFlow,
						row: { userId: string; email: string },
						folder: unknown,
						session: unknown,
						mailboxAccountId?: string,
					): Promise<number>;
				}
			).syncFolder(
				imap(server),
				{ userId, email: `${userId}@example.test` },
				folder,
				session,
				account.id,
			);
		})();
	const owner = accounts.get("zoho-owner");
	const other = accounts.get("zoho-other");
	if (!owner || !other) throw Error("Missing accounts");
	const ownerInbox: Server = {
		uidValidity: 7n,
		messages: new Map([
			[1, raw("first", "First")],
			[2, raw("second", "Second")],
			[3, raw("third", "Third")],
			[4, raw("third", "Third duplicate")],
		]),
		listFails: false,
		headerSearches: [],
	};
	const ownerSent: Server = {
		uidValidity: 7n,
		messages: new Map([[1, raw("second", "Second")]]),
		listFails: false,
		headerSearches: [],
	};
	const otherInbox: Server = {
		uidValidity: 7n,
		messages: new Map([[1, raw("second", "Second")]]),
		listFails: false,
		headerSearches: [],
	};
	expect(await syncFolder("zoho-owner", owner.inbox, ownerInbox)).toBe(3);
	expect(await syncFolder("zoho-owner", owner.sent, ownerSent)).toBe(0);
	expect(await syncFolder("zoho-other", other.inbox, otherInbox)).toBe(0);
	const copy = (userId: string, folderId: string, rfc: string) =>
		db.emailMessageSync.findFirstOrThrow({
			where: {
				userId,
				folderId,
				message: { rfcMessageId: `${rfc}@buyer.example.test` },
			},
		});
	expect(
		(await copy("zoho-owner", owner.inbox, "third")).providerMessageId,
	).toBe("4");
	expect(await db.emailMessage.count()).toBe(3);

	ownerInbox.messages.delete(2);
	await syncFolder("zoho-owner", owner.inbox, ownerInbox);
	const pending = await copy("zoho-owner", owner.inbox, "second");
	expect(pending.providerMissingAt).not.toBeNull();
	expect(pending.providerDeletedAt).toBeNull();

	ownerInbox.messages.set(2, raw("second", "Second"));
	await syncFolder("zoho-owner", owner.inbox, ownerInbox);
	expect(
		(await copy("zoho-owner", owner.inbox, "second")).providerMissingAt,
	).toBeNull();

	ownerInbox.messages.delete(2);
	await syncFolder("zoho-owner", owner.inbox, ownerInbox);
	ownerInbox.listFails = true;
	await syncFolder("zoho-owner", owner.inbox, ownerInbox);
	expect(
		(await copy("zoho-owner", owner.inbox, "second")).providerDeletedAt,
	).toBeNull();
	ownerInbox.listFails = false;
	await syncFolder("zoho-owner", owner.inbox, ownerInbox);
	const deleted = await copy("zoho-owner", owner.inbox, "second");
	expect(deleted.providerDeletedAt).not.toBeNull();
	expect(deleted.providerMissingAt).toBeNull();
	expect(deleted.inbox).toBe(false);
	const sentCopy = await copy("zoho-owner", owner.sent, "second");
	expect(sentCopy.providerDeletedAt).toBeNull();
	const otherCopy = await copy("zoho-other", other.inbox, "second");
	expect(otherCopy.providerDeletedAt).toBeNull();
	expect(otherCopy.providerMissingAt).toBeNull();
	const second = await db.emailMessage.findFirstOrThrow({
		where: { rfcMessageId: "second@buyer.example.test" },
	});
	expect(
		await db.emailMessage.count({
			where: {
				AND: [
					{ id: second.id },
					mailFolderWhere("inbox", { mailboxAccountId: owner.id }),
				],
			},
		}),
	).toBe(0);
	expect(
		await db.emailMessage.count({
			where: {
				AND: [
					{ id: second.id },
					mailFolderWhere("inbox", { mailboxAccountId: other.id }),
				],
			},
		}),
	).toBe(1);
	expect(
		await db.emailMessage.count({
			where: { AND: [{ id: second.id }, ownMailMessages("zoho-other")] },
		}),
	).toBe(1);

	ownerInbox.messages.delete(4);
	await syncFolder("zoho-owner", owner.inbox, ownerInbox);
	await syncFolder("zoho-owner", owner.inbox, ownerInbox);
	const repointed = await copy("zoho-owner", owner.inbox, "third");
	expect(repointed.providerDeletedAt).toBeNull();
	expect(repointed.providerMessageId).toBe("3");
	expect(ownerInbox.headerSearches).toContain("third@buyer.example.test");

	ownerInbox.messages.set(5, raw("second", "Second"));
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: "zoho-mail-role",
			name: "Mail",
			grants: [
				{ resource: "mail", action: "read", scope: "own" },
				{ resource: "mail", action: "update", scope: "own" },
			],
		},
	});
	await db.accessMember.create({
		data: { userId: "zoho-owner", roleIds: ["zoho-mail-role"] },
	});
	const context = await new AccessService(db).requestContext(
		"zoho-owner",
		"mailAccounts.sync",
		true,
	);
	if (!context) throw Error("Owner access context required");
	await withAccess(context, () =>
		syncFolder("zoho-owner", owner.inbox, ownerInbox),
	);
	const restored = await copy("zoho-owner", owner.inbox, "second");
	expect(restored.id).toBe(deleted.id);
	expect(restored.providerDeletedAt).toBeNull();
	expect(restored.providerMissingAt).toBeNull();
	expect(restored.providerMessageId).toBe("5");
	expect(await db.emailMessage.count()).toBe(3);
	expect(
		await db.emailMessageSync.count({
			where: { userId: "zoho-owner", folderId: owner.inbox },
		}),
	).toBe(3);

	ownerInbox.uidValidity = 8n;
	await expect(
		syncFolder("zoho-owner", owner.inbox, ownerInbox),
	).rejects.toThrow("UIDVALIDITY changed");
	expect(
		await db.emailMessageSync.count({
			where: { userId: "zoho-owner", NOT: { providerMissingAt: null } },
		}),
	).toBe(0);
});

test("Gmail user labels map to provider folders without touching local folders", async () => {
	await db.user.create({
		data: {
			id: "gmail-owner",
			name: "Gmail owner",
			email: "gmail@example.test",
		},
	});
	await db.member.create({
		data: {
			id: "gmail-owner-member",
			userId: "gmail-owner",
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessMember.create({
		data: { userId: "gmail-owner", roleIds: ["zoho-mail-role"] },
	});
	await db.account.create({
		data: {
			id: "gmail-oauth",
			accountId: "gmail-owner",
			providerId: "google",
			userId: "gmail-owner",
		},
	});
	const account = await db.mailboxAccount.create({
		data: {
			userId: "gmail-owner",
			provider: "GMAIL",
			email: "gmail@example.test",
			oauthAccountId: "gmail-oauth",
		},
	});
	const localFolder = await db.mailFolder.create({
		data: { userId: "gmail-owner", name: "本地分类" },
	});
	const sync = await db.mailboxSync.create({
		data: {
			userId: "gmail-owner",
			mailboxAccountId: account.id,
			source: "gmail",
			cursor: JSON.stringify({
				historyId: "10",
				mailbox: account.email,
				historyTypesVersion: 2,
			}),
		},
	});
	let labels: LabelList | null = {
		labels: [
			{ id: "INBOX", name: "INBOX", type: "system" },
			{ id: "Label_1", name: "客户 A", type: "user" },
			{
				id: "Label_2",
				name: "隐藏",
				type: "user",
				labelListVisibility: "labelHide",
			},
			{ id: "Label_3", name: "报价", type: "user" },
		],
	};
	const messageLabels = new Map<string, string[]>([
		["m1", ["INBOX", "Label_1"]],
		["m2", ["Label_1", "Label_3", "Label_2"]],
	]);
	let history: {
		historyId: string;
		history: Record<string, unknown>[];
	} = {
		historyId: "20",
		history: [
			{ messagesAdded: [{ message: { id: "m1" } }, { message: { id: "m2" } }] },
		],
	};
	const message = (id: string): GmailMessage => ({
		id,
		labelIds: messageLabels.get(id),
		internalDate: "1791115200000",
		payload: {
			mimeType: "text/plain",
			headers: [
				{ name: "From", value: "buyer@example.test" },
				{ name: "To", value: account.email },
				{ name: "Message-ID", value: `<${id}@example.test>` },
				{ name: "Subject", value: `Label ${id}` },
			],
			body: { data: Buffer.from(`Body ${id}`).toString("base64url") },
		},
	});
	const service = new GmailSyncService(
		scoped,
		{
			profile: async () => ({
				outcome: "ok",
				data: { emailAddress: account.email, historyId: "90" },
			}),
			listHistory: async () => ({ outcome: "ok", data: history }),
			listLabels: async () =>
				labels
					? { outcome: "ok", data: labels }
					: { outcome: "failed", reason: "down", retryable: true },
			getMessage: async (_token: string, id: string) => ({
				outcome: "ok",
				data: message(id),
			}),
		} as never,
		{
			accessTokenFor: async () => ({ outcome: "ok", accessToken: "fixture" }),
		} as never,
		new SyncStateService(scoped),
		ingestion,
	);
	Reflect.get(service, "logger").warn = () => {};
	const run = async () =>
		service.sync(
			await db.mailboxSync.findUniqueOrThrow({ where: { id: sync.id } }),
		);
	const linked = async (rfc: string) =>
		(
			await db.emailMessageSyncLabel.findMany({
				where: {
					sync: {
						mailboxAccountId: account.id,
						message: { rfcMessageId: `${rfc}@example.test` },
					},
				},
				select: { folder: { select: { providerId: true } } },
			})
		)
			.map((row) => row.folder.providerId)
			.sort();
	const inLabel = (path: string) =>
		db.emailMessage.count({
			where: mailFolderWhere(path, { mailboxAccountId: account.id }),
		});
	expect((await run()).messagesWritten).toBe(2);
	const folders = await db.mailboxAccountFolder.findMany({
		where: { mailboxAccountId: account.id, NOT: { providerId: null } },
		orderBy: { providerId: "asc" },
	});
	expect(
		folders.map((folder) => [folder.providerId, folder.name, folder.path]),
	).toEqual([
		["Label_1", "客户 A", "label:Label_1"],
		["Label_3", "报价", "label:Label_3"],
	]);
	expect(await linked("m1")).toEqual(["Label_1"]);
	expect(await linked("m2")).toEqual(["Label_1", "Label_3"]);
	expect(await inLabel("label:Label_1")).toBe(2);
	expect(await inLabel("label:Label_3")).toBe(1);
	const ownScope = ownMailMessages("gmail-owner");
	const counts = await countMailFolders(
		db,
		"gmail-owner",
		ownScope,
		account.id,
	);
	expect(counts.find((entry) => entry.path === "label:Label_1")).toMatchObject({
		name: "客户 A",
		total: 2,
	});
	expect(counts.some((entry) => entry.path === "label:Label_2")).toBe(false);

	const labelOne = folders[0]?.id;
	if (!labelOne) throw Error("Label folder required");
	labels.labels = labels.labels?.map((label) =>
		label.id === "Label_1" ? { ...label, name: "客户 A（重点）" } : label,
	);
	messageLabels.set("m1", ["INBOX"]);
	history = {
		historyId: "30",
		history: [
			{ labelsRemoved: [{ message: { id: "m1" }, labelIds: ["Label_1"] }] },
		],
	};
	expect((await run()).messagesWritten).toBe(0);
	const renamed = await db.mailboxAccountFolder.findUniqueOrThrow({
		where: {
			mailboxAccountId_providerId: {
				mailboxAccountId: account.id,
				providerId: "Label_1",
			},
		},
	});
	expect(renamed.id).toBe(labelOne);
	expect(renamed.name).toBe("客户 A（重点）");
	expect(await linked("m1")).toEqual([]);
	expect(await inLabel("label:Label_1")).toBe(1);

	labels = null;
	messageLabels.set("m2", ["Label_1"]);
	history = {
		historyId: "40",
		history: [
			{ labelsRemoved: [{ message: { id: "m2" }, labelIds: ["Label_3"] }] },
		],
	};
	expect((await run()).status).toBe("synced");
	expect(await linked("m2")).toEqual(["Label_1", "Label_3"]);

	labels = {
		labels: [{ id: "Label_1", name: "客户 A（重点）", type: "user" }],
	};
	history = { historyId: "50", history: [] };
	expect((await run()).status).toBe("synced");
	expect(
		await db.mailboxAccountFolder.count({
			where: { mailboxAccountId: account.id, providerId: "Label_3" },
		}),
	).toBe(0);
	expect(await linked("m2")).toEqual(["Label_1"]);
	expect(
		await db.emailMessage.count({ where: { rfcMessageId: "m2@example.test" } }),
	).toBe(1);
	expect(
		await db.mailFolder.findUniqueOrThrow({ where: { id: localFolder.id } }),
	).toMatchObject({ name: "本地分类" });

	history = {
		historyId: "60",
		history: [{ messagesDeleted: [{ message: { id: "m2" } }] }],
	};
	expect((await run()).status).toBe("synced");
	expect(await inLabel("label:Label_1")).toBe(0);
	expect(
		await db.emailMessage.count({
			where: {
				AND: [
					mailFolderWhere("label:Label_1", { mailboxAccountId: account.id }),
					ownMailMessages("zoho-other"),
				],
			},
		}),
	).toBe(0);
	expect(
		JSON.parse(
			(await db.mailboxSync.findUniqueOrThrow({ where: { id: sync.id } }))
				.cursor ?? "{}",
		).historyId,
	).toBe("60");
});
