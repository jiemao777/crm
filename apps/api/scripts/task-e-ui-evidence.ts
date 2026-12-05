import { createHash } from "node:crypto";
import fs from "node:fs";
import { db } from "@crm/db";
import { PDFDocument } from "pdf-lib";

const s = JSON.parse(
	fs.readFileSync("F:/AIcrm/.scratch/task-e-owned-ui/transfere.json", "utf8"),
);
const u = new URL(process.env.DATABASE_URL!);
if (u.port !== "55441" || u.pathname !== `/${s.database}`)
	throw Error("isolation");
const results = [];
for (const f of s.fixtures) {
	results.push({
		name: f.name,
		ownerId: (
			await db.company.findUniqueOrThrow({ where: { id: f.companyId } })
		).ownerId,
		oldCopies: await db.emailMessageSync.count({
			where: { messageId: f.messageId, userId: s.oldId },
		}),
		newCopies: await db.emailMessageSync.count({
			where: { messageId: f.messageId, userId: s.newId },
		}),
	});
}
const downloaded = fs.readFileSync("C:/Users/Chen/Downloads/E-acceptance.pdf");
const attachment = await db.emailAttachment.findUniqueOrThrow({
	where: { id: s.fixtures[0].attachmentId },
});
const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
if (!attachment.content || hash(downloaded) !== hash(attachment.content))
	throw Error("download mismatch");
const receipt = {
	at: new Date().toISOString(),
	database: s.database,
	oldId: s.oldId,
	newId: s.newId,
	results,
	jobs: await db.$queryRaw`SELECT status,retain,attempts,reason FROM "mailOwnerTransferJob" ORDER BY "createdAt"`,
	download: {
		bytes: downloaded.length,
		sha256: hash(downloaded),
		pages: (await PDFDocument.load(downloaded)).getPageCount(),
		matchesStoredAttachment: true,
	},
	flags: Object.fromEntries(
		[
			"MAIL_SENDING_ENABLED",
			"MAIL_SEND_QUEUE_ENABLED",
			"MAIL_AUTO_SYNC_ENABLED",
			"AGENT_BACKGROUND_TASKS_ENABLED",
		].map((k) => [k, process.env[k]]),
	),
};
fs.writeFileSync(
	"F:/AIcrm/.scratch/task-e-owned-ui/acceptance.json",
	JSON.stringify(receipt, null, 2),
);
console.log(JSON.stringify(receipt));
await db.$disconnect();
