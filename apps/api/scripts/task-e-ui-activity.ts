import fs from "node:fs";
import { db } from "@crm/db";

const s = JSON.parse(
	fs.readFileSync("F:/AIcrm/.scratch/task-e-owned-ui/transfere.json", "utf8"),
);
const u = new URL(process.env.DATABASE_URL!);
if (u.port !== "55441" || u.pathname !== `/${s.database}`)
	throw Error("isolation");
for (const f of s.fixtures) {
	await db.activity.create({
		data: {
			type: "EMAIL",
			companyId: f.companyId,
			emailThreadId: f.threadId,
			createdById: s.userId,
			subject: f.name,
			occurredAt: new Date(),
		},
	});
	await db.emailThread.update({
		where: { id: f.threadId },
		data: { messageCount: 1 },
	});
}
await db.$disconnect();
console.log("isolated activity fixtures ready");
