import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { CustomerFollowTaskSettingsService } from "../src/companies/customer-follow-task-settings.service";
import { CustomerMailReplyTaskGenerationService } from "../src/companies/customer-mail-reply-task-generation.service";
import { CustomerMailReplyTasksService } from "../src/companies/customer-mail-reply-tasks.service";

test("personal task gates and follow-up facts preserve current customer, activity and mailbox permissions", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned disposable database required");
	const token = randomUUID();
	const userId = `task-context-${token}`;
	const ownerId = `task-configurer-${token}`;
	const roleId = `task-role-${token}`;
	let companyId = "";
	let threadId = "";
	let ruleId = "";
	try {
		for (const [id, role] of [
			[userId, "member"],
			[ownerId, "owner"],
		] as const) {
			await db.user.create({
				data: {
					id,
					name: "Owned task context user",
					email: `${id}@example.test`,
				},
			});
			await ensureWorkspaceMembership(id);
			await db.member.update({
				where: {
					organizationId_userId: { organizationId: WORKSPACE_ID, userId: id },
				},
				data: { role },
			});
		}
		const grants = [
			{ resource: "company", action: "read", scope: "own" },
			{ resource: "followup", action: "read", scope: "own" },
			{ resource: "mail", action: "read", scope: "own" },
			{ resource: "mail", action: "send", scope: "own" },
		];
		await db.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true, version: 1 },
		});
		await db.accessRole.create({ data: { id: roleId, name: roleId, grants } });
		await db.accessMember.create({ data: { userId, roleIds: [roleId] } });
		const access = new AccessService(db);
		for (const path of [
			"myFollowTasks",
			"myFollowTaskReminders",
			"myMailReplyTasks",
			"myMailReplyTaskReminders",
		]) {
			const context = await access.requestContext(
				userId,
				`customerSettings.${path}`,
				false,
			);
			expect(context?.resource).toBe("company");
			expect(context?.action).toBe("read");
		}
		for (const path of ["followTaskRules", "mailReplyTaskRules", "taskRules"])
			await expect(
				access.requestContext(userId, `customerSettings.${path}`, false),
			).rejects.toThrow();
		await expect(
			access.requestContext(userId, "customerSettings.myMailReplyTasks", true),
		).rejects.toThrow();
		await expect(
			new CustomerFollowTaskSettingsService(db).listAll(userId, {}),
		).rejects.toThrow();
		const company = await db.company.create({
			data: {
				name: "Owned task context customer",
				ownerId: userId,
				lastActivityAt: new Date("2026-10-05T00:00:00Z"),
			},
		});
		companyId = company.id;
		const account = await db.mailboxAccount.create({
			data: {
				userId: ownerId,
				provider: "IMAP",
				email: `${ownerId}@example.test`,
				smtpHost: "smtp.example.invalid",
				encryptedPassword: "owned-placeholder-never-used",
				legacyDefault: false,
			},
		});
		const grant = await db.mailboxAccountGrant.create({
			data: {
				mailboxAccountId: account.id,
				recipientId: userId,
				canRead: true,
				canSend: true,
			},
		});
		const now = new Date();
		const at = (minutes: number) => new Date(now.getTime() + minutes * 60000);
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: token,
				companyId,
				firstMessageAt: at(-10),
				lastMessageAt: at(-2),
			},
		});
		threadId = thread.id;
		const source = await db.emailMessage.create({
			data: {
				threadId,
				rfcMessageId: `<${token}@example.test>`,
				direction: "INBOUND",
				fromEmail: "owned-sender@example.test",
				recipients: [],
				sentAt: at(-2),
				syncs: {
					create: {
						userId: ownerId,
						source: "imap",
						mailboxAccountId: account.id,
						customerReplyEvent: { create: { receivedAt: at(-2) } },
					},
				},
			},
			include: { syncs: true },
		});
		const rule = await db.customerMailReplyTaskRule.create({
			data: {
				name: "Owned task context rule",
				description: "",
				enabled: true,
				executorMode: "MEMBER",
				memberIds: [userId],
				target: { mode: "ALL" },
				effectiveTime: {
					timeZone: "UTC",
					weekdays: [1, 2, 3, 4, 5, 6, 7],
					start: "00:00",
					end: "23:59",
				},
				deadlineMinutes: 60,
				reminderMinutes: 30,
				createdById: ownerId,
				configuredById: ownerId,
			},
		});
		ruleId = rule.id;
		const sourceSync = source.syncs[0];
		if (!sourceSync) throw Error("Owned inbound copy required");
		expect(
			(
				await new CustomerMailReplyTaskGenerationService(db).generate(
					ruleId,
					sourceSync.id,
					userId,
				)
			).created,
		).toBe(true);
		const service = new CustomerMailReplyTasksService(db);
		const list = async () => {
			const context = await access.requestContext(
				userId,
				"customerSettings.myMailReplyTasks",
				false,
			);
			if (!context) throw Error("Enabled context required");
			return withAccess(context, () => service.list(userId, {}));
		};
		expect((await list()).followUpStatus).toBe("UNCONFIGURED");
		await db.customerFollowRuleSettings.create({
			data: {
				section: "FOLLOW_UP",
				events: ["refer_follow_remark", "refer_follow_send_mail"],
				updatedById: ownerId,
			},
		});
		await db.activity.createMany({
			data: [
				{
					companyId,
					createdById: userId,
					type: "NOTE",
					subject: "Owned visible follow-up",
					createdAt: at(-4),
				},
				{
					companyId,
					createdById: ownerId,
					type: "NOTE",
					subject: "Owned hidden follow-up",
					createdAt: at(-1),
				},
				{
					companyId,
					createdById: userId,
					type: "NOTE",
					subject: "Owned future follow-up",
					createdAt: at(10),
				},
			],
		});
		await db.emailMessage.createMany({
			data: [
				{
					threadId,
					rfcMessageId: `<visible-${token}@example.test>`,
					direction: "OUTBOUND",
					fromEmail: "owned@example.test",
					recipients: [],
					syncedByUserId: userId,
					sentAt: at(-3),
				},
				{
					threadId,
					rfcMessageId: `<hidden-${token}@example.test>`,
					direction: "OUTBOUND",
					fromEmail: "owned@example.test",
					recipients: [],
					syncedByUserId: ownerId,
					sentAt: at(-1),
				},
				{
					threadId,
					rfcMessageId: `<deleted-${token}@example.test>`,
					direction: "OUTBOUND",
					fromEmail: "owned@example.test",
					recipients: [],
					syncedByUserId: userId,
					sentAt: at(-1),
					deletedAt: now,
				},
				{
					threadId,
					rfcMessageId: `<future-${token}@example.test>`,
					direction: "OUTBOUND",
					fromEmail: "owned@example.test",
					recipients: [],
					syncedByUserId: userId,
					sentAt: at(10),
				},
			],
		});
		const visible = await list();
		expect(visible.total).toBe(1);
		expect(visible.followUpStatus).toBe("AVAILABLE");
		expect(visible.rows[0]?.latestFollowUp).toEqual({
			source: "refer_follow_send_mail",
			at: at(-3),
		});
		expect(visible.rows[0]?.company.lastActivityAt?.toISOString()).toBe(
			"2026-10-05T00:00:00.000Z",
		);
		expect(Object.keys(visible.rows[0]?.latestFollowUp ?? {}).sort()).toEqual([
			"at",
			"source",
		]);
		await db.customerFollowRuleSettings.update({
			where: { section: "FOLLOW_UP" },
			data: { events: ["refer_follow_remark"] },
		});
		expect((await list()).rows[0]?.latestFollowUp).toEqual({
			source: "refer_follow_remark",
			at: at(-4),
		});
		await db.accessRole.update({
			where: { id: roleId },
			data: { grants: grants.filter((entry) => entry.resource !== "followup") },
		});
		expect((await list()).rows[0]?.latestFollowUp).toBeNull();
		await db.customerFollowRuleSettings.update({
			where: { section: "FOLLOW_UP" },
			data: { events: ["refer_follow_edm"] },
		});
		expect((await list()).followUpStatus).toBe("UNAVAILABLE");
		expect((await list()).rows[0]?.latestFollowUp).toBeNull();
		await db.customerFollowRuleSettings.update({
			where: { section: "FOLLOW_UP" },
			data: { events: ["refer_follow_remark", "refer_follow_remark"] },
		});
		expect((await list()).followUpStatus).toBe("INVALID");
		await db.mailboxAccountGrant.update({
			where: { id: grant.id },
			data: { canRead: false },
		});
		expect((await list()).total).toBe(0);
		await db.accessRole.update({
			where: { id: roleId },
			data: { grants: grants.filter((entry) => entry.resource !== "company") },
		});
		for (const path of [
			"myFollowTasks",
			"myFollowTaskReminders",
			"myMailReplyTasks",
			"myMailReplyTaskReminders",
		])
			await expect(
				access.requestContext(userId, `customerSettings.${path}`, false),
			).rejects.toThrow();
	} finally {
		if (ruleId) {
			await db.customerMailReplyTask.deleteMany({ where: { ruleId } });
			await db.customerMailReplyTaskRule.deleteMany({ where: { id: ruleId } });
		}
		if (threadId) await db.emailThread.deleteMany({ where: { id: threadId } });
		if (companyId) await db.company.deleteMany({ where: { id: companyId } });
		await db.customerFollowRuleSettings.deleteMany({
			where: { updatedById: ownerId },
		});
		await db.accessAudit.deleteMany({
			where: { actorId: { in: [ownerId, userId] } },
		});
		await db.accessMember.deleteMany({ where: { userId } });
		await db.accessRole.deleteMany({ where: { id: roleId } });
		await db.user.deleteMany({ where: { id: { in: [ownerId, userId] } } });
		await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
		await db.$disconnect();
	}
});
