import { writeFileSync } from "node:fs";
import { db } from "@crm/db";
import { AccessService } from "../../src/access/access.service";
import { accessDatabase } from "../../src/access/access-database";
import { EmailDraftService } from "../../src/google/email-draft.service";
import { MailSendJobsService } from "../../src/mail-automation/mail-send-jobs.service";

import { requireOwnedMailDatabase } from "../support/owned-mail-database";

requireOwnedMailDatabase();
if (process.env.NODE_ENV !== "test")
	throw new Error("Isolated queue worker test environment required");
const [mode, marker, now] = process.argv.slice(2);
if (!marker || !now || !["interrupt", "recover"].includes(mode ?? ""))
	throw new Error("Invalid restart fixture arguments.");
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const drafts = new EmailDraftService(
	guarded,
	{
		async send() {
			if (mode !== "interrupt")
				throw new Error("Recovery must not submit an uncertain message.");
			writeFileSync(marker, "synthetic-provider-submission-started");
			await new Promise<void>(() => {
				setTimeout(() => process.exit(2), 30_000);
			});
			throw new Error("Unreachable synthetic SMTP response.");
		},
	} as never,
	{
		recordOutbound: async () => {
			throw new Error(
				"No outbound record is expected in this interrupted fixture.",
			);
		},
	} as never,
);
try {
	const jobs = new MailSendJobsService(guarded, drafts, access);
	await jobs.runDue(new Date(now));
} finally {
	await db.$disconnect();
}
