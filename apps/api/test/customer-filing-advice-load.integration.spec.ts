import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { AiExtractService } from "../src/agent/ai-extract.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { CustomerFilingAdviceService } from "../src/mail/customer-filing-advice.service";
import { MailLeadIntakeService } from "../src/mail/mail-lead-intake.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

const count = 20_000;

test(
	"filing advice lists stay correct and bounded on a large personal list",
	async () => {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Advice load",
				slug: "advice-load",
				createdAt: new Date(),
			},
		});
		await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
		await db.accessRole.create({
			data: {
				id: "rep-role",
				name: "Rep",
				grants: [
					{ resource: "mail", action: "read", scope: "own" },
					{ resource: "company", action: "read", scope: "own" },
				],
			},
		});
		await db.user.create({
			data: { id: "rep", name: "rep", email: "rep@example.test" },
		});
		await db.member.create({
			data: {
				id: "member-rep",
				userId: "rep",
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({
			data: { userId: "rep", roleIds: ["rep-role"] },
		});
		const seeded = performance.now();
		await db.$executeRawUnsafe(`
			INSERT INTO "emailThread"(id,"rootMessageId","firstMessageAt","lastMessageAt","messageCount","updatedAt")
			SELECT 'load-thread-'||n,'load-root-'||n,TIMESTAMP '2026-01-01'+n*INTERVAL '10 minutes',TIMESTAMP '2026-01-01'+n*INTERVAL '10 minutes',1,now()
			FROM generate_series(1,${count}) n`);
		await db.$executeRawUnsafe(`
			INSERT INTO "emailMessage"(id,"threadId","rfcMessageId","syncedByUserId",direction,"fromEmail",recipients,subject,body,"sentAt")
			SELECT 'load-message-'||n,'load-thread-'||n,'load-'||n||'@example.test','rep','INBOUND','buyer'||n||'@customer'||(n%500)||'.test','[{"kind":"to","email":"rep@example.test"}]'::jsonb,'Inquiry '||n,'Body '||n,TIMESTAMP '2026-01-01'+n*INTERVAL '10 minutes'
			FROM generate_series(1,${count}) n`);
		await db.$executeRawUnsafe(`
			INSERT INTO "customerFilingAdvice"(id,"userId","threadId","sourceMessageId",email,"companyName","trustLevel","trustRank",evidence,"lastContactAt","updatedAt")
			SELECT 'load-advice-'||lpad(n::text,5,'0'),'rep','load-thread-'||n,'load-message-'||n,'buyer'||n||'@customer'||(n%500)||'.test','Load Buyer '||n,'HIGH',3,'Load fixture',TIMESTAMP '2026-01-01'+n*INTERVAL '10 minutes',TIMESTAMP '2026-06-01'+n*INTERVAL '1 minute'
			FROM generate_series(1,${count}) n`);
		console.log(
			"LOAD seed",
			Math.round(performance.now() - seeded),
			"ms",
			count,
			"advices",
		);
		const scoped = accessDatabase(db);
		const service = new CustomerFilingAdviceService(
			scoped,
			new MailLeadIntakeService(
				scoped,
				new AiExtractService(),
				new AgentTriggerService(scoped),
				new ActivityStampService(scoped),
			),
		);
		const context = await new AccessService(db).requestContext(
			"rep",
			"customerFilingAdvice.list",
			false,
		);
		if (!context) throw Error("Access context required");
		const timed = async (
			label: string,
			input: Parameters<CustomerFilingAdviceService["list"]>[1],
		) => {
			const started = performance.now();
			const result = await withAccess(context, () =>
				service.list("rep", input),
			);
			const elapsed = Math.round(performance.now() - started);
			console.log("LOAD", label, elapsed, "ms", "total", result.total);
			return { result, elapsed };
		};
		const first = await timed("default first page", {});
		expect(first.result.total).toBe(count);
		expect(first.result.rows).toHaveLength(30);
		expect(first.result.rows[0]?.id).toBe("load-advice-20000");
		const deep = await timed("page 200 of 100", { page: 200, pageSize: 100 });
		expect(deep.result.rows).toHaveLength(100);
		expect(deep.result.rows[0]?.id).toBe("load-advice-00100");
		const end = await timed("final page", { page: 667, pageSize: 30 });
		expect(end.result.rows.map((row) => row.id)).toEqual([
			"load-advice-00020",
			"load-advice-00019",
			"load-advice-00018",
			"load-advice-00017",
			"load-advice-00016",
			"load-advice-00015",
			"load-advice-00014",
			"load-advice-00013",
			"load-advice-00012",
			"load-advice-00011",
			"load-advice-00010",
			"load-advice-00009",
			"load-advice-00008",
			"load-advice-00007",
			"load-advice-00006",
			"load-advice-00005",
			"load-advice-00004",
			"load-advice-00003",
			"load-advice-00002",
			"load-advice-00001",
		]);
		const searched = await timed("keyword", { q: "customer7.test" });
		expect(searched.result.total).toBe(count / 500);
		const ranged = await timed("contact date range", {
			contactFrom: "2026-01-10T00:00:00.000Z",
			contactTo: "2026-01-11T00:00:00.000Z",
		});
		expect(ranged.result.total).toBe(144);
		const timings = [first, deep, end, searched, ranged].map(
			(entry) => entry.elapsed,
		);
		console.log("LOAD max", Math.max(...timings), "ms");
		expect(Math.max(...timings)).toBeLessThan(15_000);
	},
	{ timeout: 300_000 },
);
