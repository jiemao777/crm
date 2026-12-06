import { randomUUID } from "node:crypto";
import fs from "node:fs";

if (
	new URL(process.env.DATABASE_URL!).pathname !== "/crm_access_control_20261006"
)
	throw new Error("Dedicated permission test database required");
const { db } = await import("@crm/db");
const { createApp } = await import("../src/create-app");
const { createDevSession } = await import("../src/auth/dev-session");
const { AccessService } = await import("../src/access/access.service");
const id = `http-access-${randomUUID()}`;
await db.user.create({
	data: { id, email: `${id}@example.test`, name: "Permission HTTP check" },
});
await db.member.create({
	data: {
		id,
		organizationId: "workspace",
		userId: id,
		role: "owner",
		createdAt: new Date(),
	},
});
const access = new AccessService(db);
await access.initialize(id);
const session = await createDevSession(
	db,
	process.env.BETTER_AUTH_SECRET!,
	`${id}@example.test`,
);
const headers = {
	cookie: `${session.cookieName}=${session.cookieValue}`,
	"content-type": "application/json",
};
const app = await createApp();
let companyId: string | undefined;
let contactId: string | undefined;
const checks: { procedure: string; status: number }[] = [];
try {
	await app.listen(0, "127.0.0.1");
	const address = app.getHttpServer().address() as { port: number };
	const base = `http://127.0.0.1:${address.port}/api/trpc`;
	for (const procedure of [
		"access.me",
		"access.overview",
		"access.preview",
		"access.mailboxes",
		"access.recordShares",
		"workspace.get",
	]) {
		const response = await fetch(`${base}/${procedure}?input=%7B%7D`, {
			headers,
		});
		const body = await response.json();
		if (!response.ok || !body.result)
			throw new Error(`${procedure} failed: ${JSON.stringify(body)}`);
		checks.push({ procedure, status: response.status });
	}
	const preview = await access.preview(id);
	await access.setEnabled(id, {
		enabled: true,
		fingerprint: preview.fingerprint,
		version: preview.version,
	});
	for (const procedure of [
		"access.me",
		"access.overview",
		"companies.list",
		"contacts.list",
		"google.drafts",
		"google.zohoStatus",
	]) {
		const response = await fetch(`${base}/${procedure}?input=%7B%7D`, {
			headers,
		});
		const body = await response.json();
		if (!response.ok || !body.result)
			throw new Error(
				`${procedure} failed under enabled policy: ${JSON.stringify(body)}`,
			);
		checks.push({ procedure, status: response.status });
	}

	const { AgentTriggerService } = await import(
		"../src/agent/agent-trigger.service"
	);
	const triggers = app.get(AgentTriggerService);
	triggers.companyCreated = async () => {};
	triggers.contactCreated = async () => {};
	async function mutate(procedure: string, input: unknown) {
		const response = await fetch(`${base}/${procedure}`, {
			method: "POST",
			headers,
			body: JSON.stringify(input),
		});
		const body = await response.json();
		if (!response.ok || !body.result)
			throw new Error(`${procedure} failed: ${JSON.stringify(body)}`);
		checks.push({ procedure, status: response.status });
		return body.result.data;
	}
	const company = await mutate("companies.create", {
		name: "Permission HTTP fixture",
		ownerId: id,
	});
	companyId = company.id;
	const contact = await mutate("contacts.create", {
		firstName: "Fixture",
		companyId,
		ownerId: id,
	});
	contactId = contact.id;
	await mutate("companies.update", {
		id: companyId,
		data: { description: "Saved under enabled policy" },
	});
	await mutate("contacts.update", {
		id: contactId,
		data: { title: "Fixture" },
	});
	await mutate("activities.create", {
		type: "NOTE",
		body: "Fixture note",
		companyId,
	});
	await mutate("google.startCompose", { mode: "NEW" });
	await mutate("google.saveDraft", {
		to: [],
		cc: [],
		bcc: [],
		subject: "Fixture",
		body: "Not sent",
	});
	await db.user.update({ where: { id }, data: { disabledAt: new Date() } });
	const response = await fetch(`${base}/access.me`, { headers });
	if (response.status !== 403)
		throw new Error(`Disabled account returned ${response.status}`);
	checks.push({ procedure: "disabled-account", status: response.status });
	fs.writeFileSync(
		"F:/AIcrm/.scratch/access-http-evidence.json",
		JSON.stringify(checks, null, 2),
	);
	console.log(`Permission HTTP checks passed: ${checks.length}`);
} finally {
	await app.close();
	await db.accessPolicy.updateMany({ data: { enabled: false } });
	await db.accessMember.deleteMany({ where: { userId: id } });
	await db.accessAudit.deleteMany({ where: { actorId: id } });
	await db.agentTask.deleteMany({ where: { userId: id } });
	if (contactId) await db.contact.deleteMany({ where: { id: contactId } });
	if (companyId) await db.company.deleteMany({ where: { id: companyId } });
	await db.user.delete({ where: { id } });
	await db.$disconnect();
}
