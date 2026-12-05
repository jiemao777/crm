import { readFileSync } from "node:fs";
import { db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import {
	pilotItemsFromPreview,
	pilotPlanHash,
	rollbackPilotBatch,
	runPilotBatch,
} from "../src/mail/mail-distribution-pilot-batch";
import { MailSharingService } from "../src/mail/mail-sharing.service";

const actorId = "cdc99726-72d9-4fee-a4ed-06e3e1a23317";
const recipientId = "okki_full_actor_674c1f08fac053e604366eb2";
const sourceAccountId = "cmimpacc0001pangooinfo01";
const batchId = "bryan-history-20261027-01";
const previewHash =
	"6ce8fbd70ba4c5bf152d8f9898dd1590e1da685635be295d3efb2751e61e6a95";
const planHash =
	"9eff6df83228a2117de523278c96245c5c2cbff02337b641374591a096baa185";
const action = process.argv[2] ?? "check";
if (!["check", "distribute", "rollback-preview", "rollback"].includes(action))
	throw Error("Invalid action");
if (
	action === "distribute" &&
	process.env.BRYAN_CONFIRM_DISTRIBUTION !== planHash
)
	throw Error("Distribution requires a separate explicit confirmation");
if (action === "rollback" && process.env.BRYAN_CONFIRM_ROLLBACK !== batchId)
	throw Error("Rollback requires a separate explicit confirmation");
for (const key of [
	"MAIL_SENDING_ENABLED",
	"MAIL_SEND_QUEUE_ENABLED",
	"MAIL_AUTO_SYNC_ENABLED",
	"AGENT_BACKGROUND_TASKS_ENABLED",
])
	if (process.env[key] !== "false") throw Error(`${key} must be false`);
const url = new URL(process.env.DATABASE_URL ?? "");
if (
	url.hostname !== "127.0.0.1" ||
	url.port !== "55440" ||
	url.pathname !== "/crm_ingcho_preview_pangoo_20261021"
)
	throw Error("Unexpected database");
const preview = readFileSync(
	"F:/AIcrm/.scratch/pangoo-reconciliation-20261026/bryan-distribution-preview-20261027.json",
	"utf8",
);
const items = pilotItemsFromPreview(preview, previewHash, {
	batchId,
	actorId,
	recipientId,
	sourceAccountId,
});
if (items.length !== 254 || pilotPlanHash(items) !== planHash)
	throw Error("Approved plan mismatch");
const lockPid = Number(process.env.BRYAN_LOCK_BACKEND_PID);
if (action !== "check" && (!Number.isInteger(lockPid) || lockPid <= 0))
	throw Error("Guarded execution lock required");
const guarded = accessDatabase(db);
try {
	if (action !== "check") {
		const [lock] = await db.$queryRaw<
			Array<{ held: boolean }>
		>`SELECT EXISTS(SELECT 1 FROM pg_locks WHERE pid=${lockPid} AND locktype='advisory' AND classid=918245::oid AND objid=27102026::oid AND objsubid=2 AND granted) AS held`;
		if (!lock?.held) throw Error("Guarded execution lock is not held");
	}
	const [identity] = await db.$queryRaw<
		Array<{ dbName: string; slug: string; nullable: string }>
	>`SELECT current_database() AS "dbName", (SELECT slug FROM organization WHERE id='workspace') AS slug, (SELECT is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='mailDistribution' AND column_name='mailboxId') AS nullable`;
	if (
		identity?.dbName !== "crm_ingcho_preview_pangoo_20261021" ||
		identity.slug !== "pangoo"
	)
		throw Error("Database identity changed");
	if (action !== "check" && identity.nullable !== "YES")
		throw Error("Mailbox ID migration is not applied");
	const access = new AccessService(guarded);
	await access.assert(actorId, "mail", "share");
	const context = await access.requestContext(
		actorId,
		"mailSharing.grantMessage",
		true,
	);
	const operation = async () =>
		action === "check"
			? {
					database: identity.dbName,
					workspace: identity.slug,
					schemaNullable: identity.nullable,
					batchId,
					previewHash,
					planHash,
					count: items.length,
				}
			: action === "distribute"
				? runPilotBatch(
						guarded,
						new MailSharingService(guarded),
						items,
						planHash,
					)
				: rollbackPilotBatch(guarded, actorId, batchId, action === "rollback");
	const result = context
		? await withAccess(context, operation)
		: await operation();
	process.stdout.write(`${JSON.stringify(result)}\n`);
} finally {
	await db.$disconnect();
}
