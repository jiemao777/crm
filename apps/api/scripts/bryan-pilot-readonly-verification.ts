import { readFileSync, writeFileSync } from "node:fs";
import { db } from "@crm/db";
import {
	downloadableMailMessages,
	readableMailMessages,
} from "@crm/db/mail-access";

const url = new URL(process.env.DATABASE_URL ?? "");
if (
	url.hostname !== "127.0.0.1" ||
	url.port !== "55440" ||
	url.pathname !== "/crm_ingcho_preview_pangoo_20261021"
)
	throw Error("Unexpected database");
for (const key of [
	"MAIL_SENDING_ENABLED",
	"MAIL_SEND_QUEUE_ENABLED",
	"MAIL_AUTO_SYNC_ENABLED",
	"AGENT_BACKGROUND_TASKS_ENABLED",
])
	if (process.env[key] !== "false") throw Error("Unsafe flag");
const path = "F:/AIcrm/.scratch/pangoo-reconciliation-20261026";
const plan = JSON.parse(
	readFileSync(`${path}/bryan-distribution-plan-20261027.json`, "utf8"),
);
const ids = plan.items.map((x: { messageId: string }) => x.messageId);
const users = {
	bryan: "okki_full_actor_674c1f08fac053e604366eb2",
	jack: "okki_full_actor_b5fd03dd91df1cfbd2f19c11",
	anna: "okki_full_actor_bf4fccd616251b678c56b9cb",
};
try {
	const results: Record<string, { readable: number; downloadable: number }> =
		{};
	for (const [name, id] of Object.entries(users))
		results[name] = {
			readable: await db.emailMessage.count({
				where: { AND: [{ id: { in: ids } }, readableMailMessages(id)] },
			}),
			downloadable: await db.emailMessage.count({
				where: { AND: [{ id: { in: ids } }, downloadableMailMessages(id, [])] },
			}),
		};
	const read = await db.mailPersonalState.count({
		where: { userId: users.bryan, messageId: { in: ids }, isRead: true },
	});
	const attachmentCount = await db.emailAttachment.count({
		where: { messageId: { in: ids } },
	});
	const result = {
		results,
		read,
		attachmentCount,
		checked: ids.length,
		at: new Date().toISOString(),
	};
	writeFileSync(
		`${path}/bryan-access-readonly-verification.json`,
		JSON.stringify(result, null, 2) + "\n",
	);
	console.log(JSON.stringify(result));
} finally {
	await db.$disconnect();
}
