import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConfigService } from "@nestjs/config";
import { contentVersion } from "../src/google/email-draft.service";
import {
	PROVIDER_DRAFT_SELECT,
	readProviderDraft,
} from "../src/google/provider-draft-content";
import type {
	ProviderDraftEntry,
	ProviderDraftMailbox,
} from "../src/google/provider-draft-imap";
import { ProviderDraftSyncService } from "../src/google/provider-draft-sync.service";
import { compileMail } from "../src/zoho/mail-mime";
import { ZohoCredentialsService } from "../src/zoho/zoho-credentials.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

class FixtureMailbox implements ProviderDraftMailbox {
	readonly path = "Drafts";
	readonly uidValidity = "123";
	readonly saved = new Map<
		number,
		{ entry: ProviderDraftEntry; raw: Buffer }
	>();
	readonly previous = new Set<bigint>();
	loseFirstResponse = false;

	async entries() {
		return new Map(
			[...this.saved.values()]
				.filter(({ entry }) => !this.previous.has(BigInt(entry.uid)))
				.map(({ entry }) => [entry.key, entry]),
		);
	}
	async read(entry: ProviderDraftEntry) {
		return this.saved.get(entry.uid)?.raw ?? null;
	}
	async append(raw: Buffer, key: string, version: string | null) {
		const uid = this.saved.size + 1;
		const entry = {
			key,
			messageId: key.slice(4),
			uid,
			size: raw.length,
			revision: version,
		};
		this.saved.set(uid, { entry, raw });
		if (this.loseFirstResponse) {
			this.loseFirstResponse = false;
			throw new Error("Fixture stopped after APPEND");
		}
		return uid;
	}
	async hidePrevious(uid: bigint) {
		this.previous.add(uid);
	}
}

test("Zoho drafts sync both ways with retries, owner isolation and no overwrite on conflict", async () => {
	const mailbox = new FixtureMailbox();
	class SyncFixture extends ProviderDraftSyncService {
		protected override readonly openMailbox: ProviderDraftSyncService["openMailbox"] =
			async (_account, _password, _readOnly, operation) => operation(mailbox);
	}
	const credentials = new ZohoCredentialsService(
		new ConfigService({
			CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
		}),
	);
	const service = new SyncFixture(db, credentials);
	const owner = "draft-fixture-owner";
	const other = "draft-fixture-other";
	const sender = "fixture@example.test";
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Draft fixture",
			slug: "draft-fixture",
			createdAt: new Date(),
		},
	});
	for (const userId of [owner, other]) {
		await db.user.create({
			data: { id: userId, name: userId, email: `${userId}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${userId}-member`,
				organizationId: WORKSPACE_ID,
				userId,
				role: "owner",
				createdAt: new Date(),
			},
		});
	}
	const account = await db.mailboxAccount.create({
		data: {
			userId: owner,
			email: sender,
			provider: "ZOHO",
			imapHost: "imap.example.test",
			encryptedPassword: credentials.encrypt("fixture"),
		},
	});
	const originalLocal = await db.emailDraft.create({
		data: {
			userId: owner,
			to: [],
			cc: [],
			bcc: [],
			subject: "Saved in CRM",
			body: "Draft body",
		},
		select: PROVIDER_DRAFT_SELECT,
	});
	const localSnapshot = {
		draftId: originalLocal.id,
		expectedContentVersion: contentVersion(originalLocal),
		expectedAttachmentIds: [],
	};
	expect((await service.push(localSnapshot, owner)).status).toBe("synced");
	expect((await service.push(localSnapshot, owner)).status).toBe("synced");
	expect(mailbox.saved.size).toBe(1);
	expect((await service.pull(owner)).imported).toBe(0);

	const remoteMessageId = "server-draft@example.test";
	const remoteKey = `mid:${remoteMessageId}`;
	async function editOnServer(subject: string) {
		const { raw } = await compileMail(
			{
				from: sender,
				to: "buyer@example.test",
				cc: "cc@example.test",
				bcc: "bcc@example.test",
				subject,
				text: "Draft body",
				priority: "high",
				messageId: `<${remoteMessageId}>`,
				attachments: [{ filename: "notes.txt", content: "notes" }],
			},
			{ keepBcc: true },
		);
		const old = (await mailbox.entries()).get(remoteKey);
		await mailbox.append(raw, remoteKey, null);
		if (old) await mailbox.hidePrevious(BigInt(old.uid));
	}
	await editOnServer("Server draft");
	expect((await service.pull(other)).supported).toBe(0);
	expect((await service.pull(owner)).imported).toBe(1);
	expect((await service.pull(owner)).imported).toBe(0);
	const draft = await db.emailDraft.findFirstOrThrow({
		where: { userId: owner, subject: "Server draft" },
		select: PROVIDER_DRAFT_SELECT,
	});
	expect(draft.senderAccountId).toBe(account.id);
	expect(draft.urgent).toBe(true);
	expect(draft.bcc).toEqual([{ email: "bcc@example.test", name: null }]);
	expect(draft.attachments.map((file) => file.filename)).toEqual(["notes.txt"]);

	await editOnServer("Server update");
	expect((await service.pull(owner)).updated).toBe(1);
	const local = await db.emailDraft.update({
		where: { id: draft.id },
		data: {
			subject: "Local update",
			markPending: true,
			privateNote: "Private fixture note",
		},
		select: PROVIDER_DRAFT_SELECT,
	});
	const snapshot = {
		draftId: local.id,
		expectedContentVersion: contentVersion(local),
		expectedAttachmentIds: local.attachments.map(({ id }) => id),
	};
	expect((await service.push(snapshot, other)).status).toBe("local");
	mailbox.loseFirstResponse = true;
	expect((await service.push(snapshot, owner)).status).toBe("failed");
	expect((await service.push(snapshot, owner)).status).toBe("synced");
	expect((await service.push(snapshot, owner)).status).toBe("synced");
	expect(mailbox.saved.size).toBe(4);
	const uploaded = (await mailbox.entries()).get(remoteKey);
	if (!uploaded) throw new Error("Expected a synchronized draft");
	const raw = await mailbox.read(uploaded);
	if (!raw) throw new Error("Expected the uploaded MIME");
	expect(await readProviderDraft(raw)).toMatchObject({
		subject: "Local update",
		urgent: true,
	});
	expect(raw.toString()).not.toContain("Private fixture note");
	expect(raw.toString()).not.toMatch(/^X-.*Pending:/im);

	const changed = await db.emailDraft.update({
		where: { id: draft.id },
		data: { subject: "Local conflict" },
		select: PROVIDER_DRAFT_SELECT,
	});
	await editOnServer("Server conflict");
	expect((await service.pull(owner)).conflicts).toBe(1);
	expect(
		(
			await service.push(
				{ ...snapshot, expectedContentVersion: contentVersion(changed) },
				owner,
			)
		).status,
	).toBe("conflict");
	expect(
		(await db.emailDraft.findUniqueOrThrow({ where: { id: draft.id } }))
			.subject,
	).toBe("Local conflict");
	expect(await db.emailSendAttempt.count()).toBe(0);
});
