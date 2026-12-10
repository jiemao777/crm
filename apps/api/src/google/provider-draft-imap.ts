import { createHash } from "node:crypto";
import { ImapFlow } from "imapflow";
import { IMAP_GREETING_TIMEOUT_MS } from "../mail/imap-connection";
import { MAX_ENCODED_MESSAGE_BYTES } from "../zoho/mail-mime";
import {
	PROVIDER_DRAFT_REVISION,
	providerDraftMessageId,
} from "./provider-draft-content";

const DRAFT_CONNECT_DEADLINE_MS = 65_000;
const DRAFT_SOCKET_TIMEOUT_MS = IMAP_GREETING_TIMEOUT_MS + 5_000;
const DRAFT_OPERATION_DEADLINE_MS = 25_000;

export type ProviderDraftEntry = {
	key: string;
	messageId: string | null;
	uid: number;
	size: number | undefined;
	revision: string | null;
};

export function providerDraftKey(
	messageId: string | null,
	folderPath: string,
	uidValidity: string,
	uid: number,
) {
	return messageId
		? `mid:${messageId}`
		: `uid:${createHash("sha256")
				.update(JSON.stringify([folderPath, uidValidity, uid]))
				.digest("hex")}`;
}

type FolderEntry = { path: string; specialUse?: string; flags: Set<string> };

export function providerDraftFolder(folders: FolderEntry[]) {
	const selectable = folders.filter(
		(folder) =>
			![...folder.flags].some((flag) => flag.toLowerCase() === "\\noselect"),
	);
	return (
		selectable.find(
			(folder) => folder.specialUse?.toLowerCase() === "\\drafts",
		) ??
		selectable.find((folder) =>
			/^(?:drafts?|草稿(?:箱|夾|夹)?)$/i.test(folder.path),
		)
	);
}

export interface ProviderDraftMailbox {
	readonly path: string;
	readonly uidValidity: string;
	entries(): Promise<Map<string, ProviderDraftEntry>>;
	read(entry: ProviderDraftEntry): Promise<Buffer | null>;
	append(raw: Buffer, key: string, version: string): Promise<number>;
	hidePrevious(uid: bigint): Promise<void>;
}

class ImapDraftMailbox implements ProviderDraftMailbox {
	constructor(
		private readonly client: ImapFlow,
		readonly path: string,
		readonly uidValidity: string,
	) {}

	async entries() {
		const ids = await this.client.search({ deleted: false }, { uid: true });
		if (ids === false) throw new Error("Draft folder could not be searched");
		const records = new Map<string, ProviderDraftEntry>();
		for (let offset = 0; offset < ids.length; offset += 100) {
			const batch = await this.client.fetchAll(
				ids.slice(offset, offset + 100),
				{
					uid: true,
					flags: true,
					envelope: true,
					size: true,
					headers: [PROVIDER_DRAFT_REVISION],
				},
				{ uid: true },
			);
			for (const item of batch) {
				if (item.flags?.has("\\Deleted")) continue;
				const messageId = providerDraftMessageId(item.envelope?.messageId);
				const key = providerDraftKey(
					messageId,
					this.path,
					this.uidValidity,
					item.uid,
				);
				if ((records.get(key)?.uid ?? 0) > item.uid) continue;
				const revision =
					/^x-crm-draft-version:[ \t]*([a-f0-9]{64})[ \t]*\r?$/im.exec(
						item.headers?.toString("utf8") ?? "",
					)?.[1] ?? null;
				records.set(key, {
					key,
					messageId,
					uid: item.uid,
					size: item.size,
					revision,
				});
			}
		}
		return records;
	}

	async read(entry: ProviderDraftEntry) {
		if (!entry.size || entry.size > MAX_ENCODED_MESSAGE_BYTES) return null;
		const message = await this.client.fetchOne(
			String(entry.uid),
			{ source: { maxLength: MAX_ENCODED_MESSAGE_BYTES }, flags: true },
			{ uid: true },
		);
		if (
			!message ||
			message.flags?.has("\\Deleted") ||
			message.source?.length !== entry.size
		)
			return null;
		return message.source;
	}

	async append(raw: Buffer, key: string, version: string) {
		const result = await this.client.append(this.path, raw, ["\\Draft"]);
		if (!result) throw new Error("Draft was not saved by the provider");
		if (result.uid && result.uidValidity?.toString() === this.uidValidity)
			return result.uid;
		const entry = (await this.entries()).get(key);
		if (entry?.revision !== version)
			throw new Error("Draft save could not be verified");
		return entry.uid;
	}

	async hidePrevious(uid: bigint) {
		if (
			!(await this.client.messageFlagsAdd(String(uid), ["\\Deleted"], {
				uid: true,
			}))
		)
			throw new Error("The previous draft could not be superseded");
	}
}

export async function withProviderDraftMailbox<T>(
	account: {
		email: string;
		imapHost: string;
		imapPort: number;
		imapSecure: boolean;
	},
	password: string,
	readOnly: boolean,
	operation: (mailbox: ProviderDraftMailbox) => Promise<T>,
) {
	const client = new ImapFlow({
		host: account.imapHost,
		port: account.imapPort,
		secure: account.imapSecure,
		doSTARTTLS: !account.imapSecure,
		auth: { user: account.email, pass: password },
		logger: false,
		disableAutoIdle: true,
		connectionTimeout: 8_000,
		greetingTimeout: IMAP_GREETING_TIMEOUT_MS,
		socketTimeout: DRAFT_SOCKET_TIMEOUT_MS,
		maxLiteralSize: MAX_ENCODED_MESSAGE_BYTES,
	});
	client.on("error", () => undefined);
	let timer = setTimeout(() => client.close(), DRAFT_CONNECT_DEADLINE_MS);
	try {
		await client.connect();
		clearTimeout(timer);
		timer = setTimeout(() => client.close(), DRAFT_OPERATION_DEADLINE_MS);
		const folder = providerDraftFolder(await client.list());
		if (!folder) throw new Error("No draft folder on the provider");
		const lock = await client.getMailboxLock(folder.path, { readOnly });
		try {
			if (
				!client.mailbox ||
				client.mailbox.path !== folder.path ||
				!client.mailbox.uidValidity
			)
				throw new Error("The draft folder could not be opened");
			return await operation(
				new ImapDraftMailbox(
					client,
					folder.path,
					client.mailbox.uidValidity.toString(),
				),
			);
		} finally {
			lock.release();
		}
	} finally {
		try {
			if (client.usable) await client.logout();
		} finally {
			client.close();
			clearTimeout(timer);
		}
	}
}
