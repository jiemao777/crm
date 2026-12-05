import { db } from "@crm/db";
import { accessDatabase } from "../src/access/access-database";
import { MailAutoDistributionService } from "../src/mail/mail-auto-distribution.service";
import { MailOwnerTransferService } from "../src/mail/mail-owner-transfer.service";
import { MailSharingService } from "../src/mail/mail-sharing.service";

if (!["--run", "--once"].includes(process.argv[2] ?? ""))
	throw Error("Explicit worker start required");
const scoped = accessDatabase(db);
const worker = new MailAutoDistributionService(
	scoped,
	new MailSharingService(scoped),
);
let stopped = false;
process.on("SIGINT", () => {
	stopped = true;
});
process.on("SIGTERM", () => {
	stopped = true;
});
try {
	while (!stopped) {
		try {
			const transfers = await new MailOwnerTransferService(
				scoped,
			).processBatch();
			if (transfers.length)
				console.log(
					JSON.stringify({
						operation: "mail.owner_transfer",
						results: transfers,
					}),
				);
			const result = await worker.processBatch();
			if (result.length)
				console.log(
					JSON.stringify({
						operation: "mail.auto_distribution",
						results: result,
					}),
				);
		} catch (error) {
			console.error(
				JSON.stringify({
					operation: "mail.auto_distribution",
					status: "retry",
					error: error instanceof Error ? error.name : "unknown",
				}),
			);
		}
		if (process.argv[2] === "--once") stopped = true;
		if (!stopped) await new Promise((resolve) => setTimeout(resolve, 5000));
	}
} finally {
	await db.$disconnect();
}
