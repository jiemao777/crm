import { db } from "@crm/db";
import { requireWorkspaceRole } from "../src/crm/access";
import { MailOwnerTransferService } from "../src/mail/mail-owner-transfer.service";

const [action, actorId, jobId, confirmation] = process.argv.slice(2);
const url = new URL(process.env.DATABASE_URL ?? "");
if (
	url.hostname !== "127.0.0.1" ||
	!(
		(url.port === "55441" &&
			/^\/crm_main_products_test_[a-f0-9]{32}$/.test(url.pathname)) ||
		(url.port === "55440" &&
			url.pathname === "/crm_ingcho_preview_pangoo_20261021")
	)
)
	throw Error("Unexpected database");
for (const key of [
	"MAIL_SENDING_ENABLED",
	"MAIL_SEND_QUEUE_ENABLED",
	"MAIL_AUTO_SYNC_ENABLED",
	"AGENT_BACKGROUND_TASKS_ENABLED",
])
	if (process.env[key] !== "false") throw Error("Unsafe flag");
if (!["preview", "apply"].includes(action ?? "") || !actorId || !jobId)
	throw Error(
		"Usage: preview|apply ADMIN_ID JOB_ID [EXACT_JOB_ID_CONFIRMATION]",
	);
try {
	const role = await requireWorkspaceRole(db, actorId);
	if (role !== "owner" && role !== "admin")
		throw Error("Administrator required");
	const [job] = await db.$queryRaw<
		{ id: string; status: string; retain: boolean; input: unknown }[]
	>`SELECT id,status,retain,input FROM "mailOwnerTransferJob" WHERE id=${jobId}`;
	if (!job) throw Error("Job not found");
	if (action === "preview")
		console.log(
			JSON.stringify({
				...job,
				dryRun: true,
				exactValidation:
					"Performed again transactionally on apply; preview grants no execution authorization",
			}),
		);
	else {
		if (confirmation !== jobId)
			throw Error("Explicit separate rollback confirmation required");
		console.log(
			JSON.stringify({
				jobId,
				...(await new MailOwnerTransferService(db).rollback(actorId, jobId)),
			}),
		);
	}
} finally {
	await db.$disconnect();
}
