import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { AiExtractService } from "../src/agent/ai-extract.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	adviceColumns,
	adviceListInput,
} from "../src/mail/customer-filing-advice.contracts";
import { CustomerFilingAdviceService } from "../src/mail/customer-filing-advice.service";
import { MailLeadIntakeService } from "../src/mail/mail-lead-intake.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("filing advice owner filters preserve current read scope and personal-only review", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Advice filter tests",
			slug: "advice-filters",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	const ownGrants = [
		{ resource: "mail", action: "read", scope: "own" },
		{ resource: "company", action: "read", scope: "own" },
	];
	await db.accessRole.create({
		data: {
			id: "manager-role",
			name: "Manager",
			grants: [
				...ownGrants,
				{ resource: "mail", action: "read", scope: "managed_department_tree" },
			],
		},
	});
	await db.accessRole.create({
		data: { id: "personal-role", name: "Personal", grants: ownGrants },
	});
	const parent = await db.accessTeam.create({ data: { name: "Sales" } });
	const child = await db.accessTeam.create({
		data: { name: "East", parentId: parent.id },
	});
	const other = await db.accessTeam.create({ data: { name: "Other" } });
	for (const [id, team, manager] of [
		["manager", parent.id, true],
		["nested", child.id, false],
		["outsider", other.id, false],
		["disabled", child.id, false],
	] as const) {
		await db.user.create({
			data: {
				id,
				name: id,
				email: `${id}@example.test`,
				disabledAt: id === "disabled" ? new Date() : null,
			},
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({
			data: {
				userId: id,
				roleIds: [manager ? "manager-role" : "personal-role"],
				teamIds: [team],
				managedTeamIds: manager ? [parent.id] : [],
			},
		});
	}
	const from = "2026-10-01T00:00:00.000Z";
	const to = "2026-10-02T00:00:00.000Z";
	const make = async (
		id: string,
		owner: string,
		contacted: string,
		updated: string,
	) => {
		const at = new Date(contacted);
		const thread = await db.emailThread.create({
			data: {
				id: `${id}-thread`,
				rootMessageId: `${id}-root`,
				firstMessageAt: at,
				lastMessageAt: at,
				messageCount: 1,
			},
		});
		const source = await db.emailMessage.create({
			data: {
				id: `${id}-message`,
				threadId: thread.id,
				rfcMessageId: `${id}@example.test`,
				direction: "INBOUND",
				syncedByUserId: owner,
				fromEmail: "buyer@customer.test",
				recipients: [{ kind: "to", email: `${owner}@example.test` }],
				subject: id,
				body: id,
				sentAt: at,
			},
		});
		return db.customerFilingAdvice.create({
			data: {
				id,
				userId: owner,
				threadId: thread.id,
				sourceMessageId: source.id,
				email: "buyer@customer.test",
				companyName: "Buyer",
				trustLevel: "HIGH",
				trustRank: 3,
				evidence: "Fixture source",
				lastContactAt: at,
				updatedAt: new Date(updated),
			},
		});
	};
	await make("own-start", "manager", from, "2026-10-05T00:00:00Z");
	await make("own-end", "manager", to, "2026-10-04T00:00:00Z");
	await make(
		"nested",
		"nested",
		"2026-10-01T12:00:00Z",
		"2026-10-06T00:00:00Z",
	);
	await make("outsider", "outsider", from, "2026-10-07T00:00:00Z");
	await make("disabled", "disabled", from, "2026-10-08T00:00:00Z");
	await db.customerFilingAdvice.create({
		data: {
			id: "wrong-owner",
			userId: "nested",
			threadId: "outsider-thread",
			sourceMessageId: "outsider-message",
			email: "wrong@customer.test",
			companyName: "Wrong",
			trustLevel: "LOW",
			evidence: "Wrong owner",
			lastContactAt: new Date(from),
		},
	});
	await db.customerFilingAdvice.create({
		data: {
			id: "wrong-thread",
			userId: "nested",
			threadId: "own-start-thread",
			sourceMessageId: "nested-message",
			email: "thread@customer.test",
			companyName: "Wrong thread",
			trustLevel: "LOW",
			evidence: "Wrong thread",
			lastContactAt: new Date(from),
		},
	});
	const scoped = accessDatabase(db);
	const intake = new MailLeadIntakeService(
		scoped,
		new AiExtractService(),
		new AgentTriggerService(scoped),
		new ActivityStampService(scoped),
	);
	const service = new CustomerFilingAdviceService(scoped, intake);
	const context = await new AccessService(db).requestContext(
		"manager",
		"customerFilingAdvice.list",
		false,
	);
	expect(context).not.toBeNull();
	if (!context) throw Error("Access context required");
	await withAccess(context, async () => {
		expect(
			(await service.owners("manager")).owners.map((row) => row.id).sort(),
		).toEqual(["manager", "nested"]);
		expect(
			(await service.list("manager", {})).rows.map((row) => row.id),
		).toEqual(["own-start", "own-end"]);
		expect(
			(
				await service.list("manager", { contactFrom: from, contactTo: to })
			).rows.map((row) => row.id),
		).toEqual(["own-start"]);
		const selected = await service.list("manager", {
			ownerIds: ["manager", "nested"],
			contactFrom: from,
			contactTo: to,
		});
		expect(selected.rows.map((row) => row.id)).toEqual(["nested", "own-start"]);
		expect(selected.total).toBe(2);
		expect(selected.rows[0]).toMatchObject({
			isOwn: false,
			canReview: false,
			user: { id: "nested" },
			lastMail: { id: "nested-message", threadId: "nested-thread" },
		});
		expect(selected.rows[1]).toMatchObject({ isOwn: true, canReview: true });
		expect(
			(await service.list("manager", { ownerIds: ["nested"], q: "Buyer" }))
				.total,
		).toBe(1);
		await expect(
			service.list("manager", { ownerIds: ["outsider"] }),
		).rejects.toThrow("没有查看");
		await expect(
			service.list("manager", { ownerIds: ["disabled"] }),
		).rejects.toThrow("没有查看");
		await expect(
			service.list("nested", { ownerIds: ["manager"] }),
		).rejects.toThrow("没有查看");
		await expect(
			service.reject("manager", { id: "nested", reason: 1 }),
		).rejects.toThrow("建议不存在");
		await expect(
			service.accept("manager", {
				id: "nested",
				fields: { companyName: "Buyer", email: "buyer@customer.test" },
			}),
		).rejects.toThrow("建议不存在");
		expect(await db.company.count()).toBe(0);
		await expect(
			service.accept("manager", {
				id: "own-start",
				fields: { companyName: "Buyer", email: "buyer@customer.test" },
			}),
		).rejects.toThrow();
		expect(
			(
				await db.customerFilingAdvice.findUniqueOrThrow({
					where: { id: "own-start" },
				})
			).status,
		).toBe("PENDING");
		const preferences = {
			visibleColumns: [...adviceColumns],
			columnOrder: [...adviceColumns],
			filters: adviceListInput.parse({
				ownerIds: ["nested"],
				contactFrom: from,
				contactTo: to,
				sort: "lastContactAt",
				direction: "asc",
			}),
		};
		await service.savePreferences("manager", preferences);
		expect((await service.preferences("manager")).filters).toMatchObject({
			ownerIds: ["nested"],
			contactFrom: from,
			contactTo: to,
			sort: "lastContactAt",
			direction: "asc",
		});
		await expect(
			service.savePreferences("manager", {
				...preferences,
				filters: { ...preferences.filters, ownerIds: ["outsider"] },
			}),
		).rejects.toThrow("没有查看");
		await db.user.update({
			where: { id: "nested" },
			data: { disabledAt: new Date() },
		});
		await expect(
			service.list("manager", { ownerIds: ["nested"] }),
		).rejects.toThrow("没有查看");
		await db.user.update({
			where: { id: "nested" },
			data: { disabledAt: null },
		});
		await db.accessMember.update({
			where: { userId: "nested" },
			data: { teamIds: [other.id] },
		});
		await expect(
			service.list("manager", { ownerIds: ["nested"] }),
		).rejects.toThrow("没有查看");
		await db.accessMember.update({
			where: { userId: "nested" },
			data: { teamIds: [child.id] },
		});
		await db.member.delete({ where: { id: "member-nested" } });
		await expect(
			service.list("manager", { ownerIds: ["nested"] }),
		).rejects.toThrow("没有查看");
		await db.member.create({
			data: {
				id: "member-nested",
				userId: "nested",
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		expect(
			(await service.list("manager", { ownerIds: ["nested"] })).total,
		).toBe(1);
		await db.accessRole.update({
			where: { id: "manager-role" },
			data: { grants: ownGrants },
		});
		await expect(
			service.list("manager", { ownerIds: ["nested"] }),
		).rejects.toThrow("没有查看");
		expect(
			(await service.owners("manager")).owners.map((row) => row.id),
		).toEqual(["manager"]);
		expect(
			await service.reject("manager", { id: "own-start", reason: 1 }),
		).toEqual({ rejected: true });
		expect(
			(
				await db.customerFilingAdvice.findUniqueOrThrow({
					where: { id: "own-start" },
				})
			).status,
		).toBe("REJECTED");
		await db.user.update({
			where: { id: "manager" },
			data: { disabledAt: new Date() },
		});
		await expect(service.list("manager", {})).rejects.toThrow("停用");
	});
	expect(
		adviceListInput.safeParse({ contactFrom: to, contactTo: from }).success,
	).toBe(false);
	expect(
		adviceListInput.safeParse({ contactFrom: from, contactTo: from }).success,
	).toBe(false);
	expect(adviceListInput.safeParse({ contactFrom: "2026-10-01" }).success).toBe(
		false,
	);
	expect(adviceListInput.parse({}).sort).toBe("updatedAt");
});
