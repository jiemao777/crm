import { db } from "@crm/db";
import { MailAutoReplyLeaseService } from "../../src/mail-settings/mail-auto-reply-lease.service";
import { MailAutoReplyRunnerService } from "../../src/mail-settings/mail-auto-reply-runner.service";
import type { ZohoSmtpService } from "../../src/zoho/zoho-smtp.service";
import { requireOwnedMailDatabase } from "./owned-mail-database";

requireOwnedMailDatabase();
if (process.env.AUTO_REPLY_RUN_TEST !== "isolated")
	throw new Error("Dedicated auto reply worker marker required");
const id = process.argv[2];
if (!id) throw new Error("Missing isolated delivery ID");
let calls = 0;
const smtp = {
	async send() {
		calls++;
		process.stdout.write(`${JSON.stringify({ stage: "sending" })}\n`);
		await new Promise<void>((resolve) =>
			process.stdin.once("data", () => {
				process.stdin.pause();
				resolve();
			}),
		);
		return {};
	},
} as unknown as ZohoSmtpService;
try {
	const ran = await new MailAutoReplyRunnerService(
		db,
		new MailAutoReplyLeaseService(db),
		smtp,
	).run(id);
	process.stdout.write(
		`${JSON.stringify({ stage: "finished", ran, calls })}\n`,
	);
} finally {
	process.stdin.destroy();
	await db.$disconnect();
}
