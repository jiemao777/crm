import { readFileSync, writeFileSync } from "node:fs";
import { db } from "@crm/db";
import { NotFoundException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ConversationService } from "../src/google/conversation.service";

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
const plan = JSON.parse(
	readFileSync(
		"F:/AIcrm/.scratch/pangoo-reconciliation-20261026/anna-distribution-plan-20261027.json",
		"utf8",
	),
);
const users = {
	bryan: "okki_full_actor_674c1f08fac053e604366eb2",
	jack: "okki_full_actor_b5fd03dd91df1cfbd2f19c11",
	anna: "okki_full_actor_bf4fccd616251b678c56b9cb",
};
const samples = Array.from(
	new Map(
		plan.items.map((x: { companyId: string; threadId: string }) => [
			x.companyId,
			x,
		]),
	).values(),
) as Array<{ companyId: string; threadId: string }>;
samples.splice(3);
const attachment = await db.emailAttachment.findFirst({
	where: {
		messageId: {
			in: plan.items.map((x: { messageId: string }) => x.messageId),
		},
	},
	select: { id: true },
});
if (!attachment) throw Error("No attachment found");
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const service = new ConversationService(
	guarded,
	undefined as never,
	undefined as never,
);
try {
	const result: Record<string, unknown> = {};
	for (const [name, userId] of Object.entries(users)) {
		const checks = [];
		for (const sample of samples) {
			const context = await access.requestContext(
				userId,
				"google.thread",
				false,
			);
			try {
				const operation = () => service.thread(sample.threadId, userId);
				const thread = context
					? await withAccess(context, operation)
					: await operation();
				checks.push({
					companyId: sample.companyId,
					visible: true,
					messageCount: thread.messageCount,
				});
			} catch (e) {
				if (!(e instanceof NotFoundException)) throw e;
				checks.push({
					companyId: sample.companyId,
					visible: false,
					status: 404,
				});
			}
		}
		const context = await access.requestContext(
			userId,
			"google.attachment",
			false,
		);
		let attachmentVisible = false;
		try {
			const operation = () => service.attachmentContent(attachment.id, userId);
			const file = context
				? await withAccess(context, operation)
				: await operation();
			attachmentVisible = Boolean(file.content && file.size);
		} catch (e) {
			if (!(e instanceof NotFoundException)) throw e;
		}
		result[name] = { checks, attachmentVisible };
	}
	const record = {
		at: new Date().toISOString(),
		scope:
			"direct production service methods with actual user IDs and access context, not authenticated HTTP sessions",
		result,
	};
	writeFileSync(
		"F:/AIcrm/.scratch/pangoo-reconciliation-20261026/anna-service-access-samples.json",
		`${JSON.stringify(record, null, 2)}\n`,
	);
	console.log(JSON.stringify(record));
} finally {
	await db.$disconnect();
}
