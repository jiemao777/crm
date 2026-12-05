import fs from "node:fs";
import { db } from "@crm/db";
import { AccessService } from "../src/access/access.service";

const profile = JSON.parse(
	fs.readFileSync("F:/AIcrm/.scratch/ingcho-local-runtime.json", "utf8"),
);
if (
	new URL(process.env.DATABASE_URL!).pathname !== `/${profile.database}` ||
	!profile.database.startsWith("crm_ingcho_preview_")
)
	throw new Error("Local working database required");
const owner = await db.member.findFirstOrThrow({
	where: {
		organizationId: "workspace",
		role: "owner",
		user: { disabledAt: null },
	},
	select: { userId: true },
});
const service = new AccessService(db);
try {
	if (!process.argv.includes("--read-only"))
		await service.initialize(owner.userId);
	const preview = await service.preview(owner.userId);
	if (process.argv.includes("--enable") && !preview.enabled)
		await service.setEnabled(owner.userId, {
			enabled: true,
			fingerprint: preview.fingerprint,
			version: preview.version,
		});
	const policy = await db.accessPolicy.findUniqueOrThrow({
		where: { id: "workspace" },
	});
	const evidence = {
		database: profile.database,
		enabled: policy.enabled,
		checkedAt: new Date().toISOString(),
		members: preview.rows.length,
		missingRoles: preview.rows.filter((row) => row.missingRole).length,
		totalCompanies: preview.totalCompanies,
		totalContacts: preview.totalContacts,
		roles: (await db.accessRole.findMany()).map((role) => role.name),
	};
	fs.writeFileSync(
		"F:/AIcrm/.scratch/access-working-evidence.json",
		JSON.stringify(evidence, null, 2),
	);
	console.log(JSON.stringify(evidence));
} finally {
	await db.$disconnect();
}
