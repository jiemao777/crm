import { db } from "@crm/db";
import { credentialCipher } from "@crm/db/credentials";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { messageReplyReferences, normaliseMessageId } from "../src/google/mime";

const [action, accountId, threadList] = process.argv.slice(2);
const threadIds = threadList?.split(",").filter(Boolean) ?? [];
if (
	(action !== "preview" && action !== "apply") ||
	!accountId ||
	!threadIds.length
)
	throw Error("Usage: preview|apply MAILBOX_ACCOUNT_ID THREAD_ID[,THREAD_ID]");

try {
	const account = await db.mailboxAccount.findUniqueOrThrow({
		where: { id: accountId },
	});
	const password = credentialCipher(
		process.env.CREDENTIALS_ENCRYPTION_KEY ??
			process.env.MAIL_CREDENTIALS_ENCRYPTION_KEY,
	)?.decrypt(account.encryptedPassword ?? "");
	if (!account.imapHost || !password)
		throw Error("The mailbox account has no readable IMAP credential");
	const copies = await db.emailMessageSync.findMany({
		where: {
			mailboxAccountId: account.id,
			providerDeletedAt: null,
			providerMessageId: { not: null },
			folder: { uidValidity: { not: null } },
			message: { threadId: { in: threadIds } },
		},
		select: {
			providerMessageId: true,
			folder: { select: { path: true, uidValidity: true } },
			message: {
				select: { id: true, rfcMessageId: true, originalRfcMessageId: true },
			},
		},
	});
	const client = new ImapFlow({
		host: account.imapHost,
		port: account.imapPort,
		secure: account.imapSecure,
		doSTARTTLS: !account.imapSecure,
		auth: { user: account.email, pass: password },
		disableAutoIdle: true,
		logger: false,
	});
	const counts = { copies: copies.length, matched: 0, updated: 0, skipped: 0 };
	await client.connect();
	try {
		for (const path of new Set(copies.map((copy) => copy.folder?.path))) {
			if (!path) continue;
			const mailbox = await client.mailboxOpen(path, { readOnly: true });
			for (const copy of copies.filter(
				(entry) => entry.folder?.path === path,
			)) {
				const fetched =
					copy.folder?.uidValidity === mailbox.uidValidity.toString()
						? await client.fetchOne(
								copy.providerMessageId ?? "",
								{ headers: ["message-id", "in-reply-to", "references"] },
								{ uid: true },
							)
						: false;
				const parsed =
					fetched && fetched.headers
						? await simpleParser(fetched.headers)
						: null;
				const original = parsed?.messageId?.trim();
				const stored =
					copy.message.originalRfcMessageId ?? copy.message.rfcMessageId;
				if (
					!original ||
					normaliseMessageId(original) !== normaliseMessageId(stored)
				) {
					counts.skipped += 1;
					continue;
				}
				counts.matched += 1;
				const replyReferences = messageReplyReferences(
					parsed?.references,
					parsed?.inReplyTo,
				);
				console.log(
					JSON.stringify({ id: copy.message.id, original, replyReferences }),
				);
				if (action === "preview") continue;
				const [identity, references] = await db.$transaction([
					db.emailMessage.updateMany({
						where: { id: copy.message.id, originalRfcMessageId: null },
						data: { originalRfcMessageId: original },
					}),
					db.emailMessage.updateMany({
						where: { id: copy.message.id, replyReferences: null },
						data: { replyReferences },
					}),
				]);
				if (identity.count || references.count) counts.updated += 1;
			}
		}
	} finally {
		await client.logout();
	}
	console.log(JSON.stringify({ action, ...counts }));
} finally {
	await db.$disconnect();
}
