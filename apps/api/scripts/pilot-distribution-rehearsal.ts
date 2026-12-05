import { readFileSync } from "node:fs";
import { db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { type PilotItem } from "../src/mail/mail-distribution-pilot";
import {
	pilotPlanHash,
	rollbackPilotBatch,
	runPilotBatch,
} from "../src/mail/mail-distribution-pilot-batch";
import { MailSharingService } from "../src/mail/mail-sharing.service";
import { requireOwnedMailDatabase } from "../test/support/owned-mail-database";

requireOwnedMailDatabase();
for (const key of [
	"MAIL_SENDING_ENABLED",
	"MAIL_SEND_QUEUE_ENABLED",
	"MAIL_AUTO_SYNC_ENABLED",
	"AGENT_BACKGROUND_TASKS_ENABLED",
])
	if (process.env[key] !== "false") throw new Error(`${key} must be false`);
const [command, file, option] = process.argv.slice(2);
if (
	!file ||
	!["run", "rollback-preview", "rollback-test"].includes(command ?? "")
)
	throw new Error(
		"Usage: pilot-distribution-rehearsal.ts run|rollback-preview|rollback-test <synthetic-plan.json> [limit]",
	);
const manifest = JSON.parse(readFileSync(file, "utf8")) as {
	planHash: string;
	items: PilotItem[];
};
if (
	!Array.isArray(manifest.items) ||
	!manifest.items.length ||
	manifest.planHash !== pilotPlanHash(manifest.items)
)
	throw new Error("Invalid plan");
const first = manifest.items[0];
if (!first) throw new Error("Empty plan");
const guarded = accessDatabase(db);
const context = await new AccessService(guarded).requestContext(
	first.actorId,
	"mailSharing.grantMessage",
	true,
);
const execute = async () =>
	command === "run"
		? runPilotBatch(
				guarded,
				new MailSharingService(guarded),
				manifest.items,
				manifest.planHash,
				option === undefined ? manifest.items.length : Number(option),
			)
		: rollbackPilotBatch(
				guarded,
				first.actorId,
				first.batchId,
				command === "rollback-test",
			);
try {
	const result = context ? await withAccess(context, execute) : await execute();
	process.stdout.write(`${JSON.stringify(result)}\n`);
} finally {
	await db.$disconnect();
}
