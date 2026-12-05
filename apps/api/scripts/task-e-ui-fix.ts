import fs from "node:fs";
import { db } from "@crm/db";
import { parseGrants } from "@crm/db/access-policy";

const s = JSON.parse(
	fs.readFileSync("F:/AIcrm/.scratch/task-e-owned-ui/transfere.json", "utf8"),
);
const u = new URL(process.env.DATABASE_URL!);
if (u.port !== "55441" || u.pathname !== `/${s.database}`)
	throw Error("isolation");
const grants = [
	{ resource: "company", action: "read", scope: "own" },
	{ resource: "company", action: "assign", scope: "own" },
	{ resource: "contact", action: "read", scope: "own" },
	{ resource: "followup", action: "read", scope: "own" },
	{ resource: "mail", action: "read", scope: "own" },
	{ resource: "mail", action: "download", scope: "own" },
];
parseGrants(grants);
await db.accessRole.update({ where: { id: "sales" }, data: { grants } });
await db.$disconnect();
console.log("isolated fixture grants corrected");
