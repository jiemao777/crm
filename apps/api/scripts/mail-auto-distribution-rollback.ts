import { db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { rollbackAutomaticDistribution } from "../src/mail/mail-auto-distribution-rollback";

const [action, eventId] = process.argv.slice(2);
const url = new URL(process.env.DATABASE_URL ?? "");
if (
	url.hostname !== "127.0.0.1" ||
	!(
		(url.port === "55440" &&
			url.pathname === "/crm_ingcho_preview_pangoo_20261021") ||
		(url.port === "55441" &&
			/^\/crm_main_products_test_[a-f0-9]{32}$/.test(url.pathname))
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
if (
	!["preview", "apply"].includes(action ?? "") ||
	!eventId ||
	eventId.length > 200
)
	throw Error("Usage: preview|apply EVENT_ID");
if (
	action === "apply" &&
	process.env.AUTO_DISTRIBUTION_ROLLBACK_CONFIRM !== eventId
)
	throw Error("Explicit separate rollback confirmation required");
const scoped = accessDatabase(db);
try {
	const event = await db.mailAutoDistributionEvent.findUnique({
		where: { id: eventId },
		select: { actorId: true },
	});
	if (!event) throw Error("Event not found");
	const context = await new AccessService(scoped).requestContext(
		event.actorId,
		"mailSharing.grantMessage",
		true,
	);
	const operation = () =>
		rollbackAutomaticDistribution(
			scoped,
			event.actorId,
			eventId,
			action === "apply",
		);
	const result = context
		? await withAccess(context, operation)
		: await operation();
	console.log(
		JSON.stringify({ eventId, dryRun: action !== "apply", ...result }),
	);
} finally {
	await db.$disconnect();
}
