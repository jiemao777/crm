import { db } from "@crm/db";
import { MailAutoReplyLeaseService } from "../../src/mail-settings/mail-auto-reply-lease.service";
import { requireOwnedMailDatabase } from "./owned-mail-database";

requireOwnedMailDatabase();
if (process.env.AUTO_REPLY_CLAIM_TEST !== "isolated")
	throw new Error("Dedicated auto reply worker marker required");
const id = process.argv[2];
if (!id) throw new Error("Missing isolated delivery ID");
try {
	const lease = await new MailAutoReplyLeaseService(db).claim(id);
	process.stdout.write(`${JSON.stringify({ claimed: lease !== null })}\n`);
} finally {
	await db.$disconnect();
}
