import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { readableMailMessages } from "@crm/db/mail-access";
import { AccessService } from "../src/access/access.service";
import { currentAccess, withAccess } from "../src/access/access-context";
import { MailSharingService } from "../src/mail/mail-sharing.service";
import { WebsiteInquiryService } from "../src/mail/website-inquiry.service";
import { replyQueueMessages } from "../src/mail-work/reply-queue";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const ns = `form-${randomUUID()}`;
const operator = `${ns}-operator`,
	source = `${ns}-source`,
	a = `${ns}-a`,
	b = `${ns}-b`;
const users = [source, operator, a, b];
const scoped = scopedDatabase(db, currentAccess);
const service = new WebsiteInquiryService(
	scoped,
	new MailSharingService(scoped),
);
const access = new AccessService(scoped);
const threadIds: string[] = [];
let previousPolicy: boolean | null = null;
const formEmail = `${ns}@buyer.test`;
async function request<T>(
	userId: string,
	method: string,
	write: boolean,
	operation: () => Promise<T>,
) {
	return withAccess(
		await access.requestContext(userId, `websiteInquiry.${method}`, write),
		operation,
	);
}
async function form(email: string | null = formEmail) {
	const t = await db.emailThread.create({
		data: {
			rootMessageId: randomUUID(),
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	threadIds.push(t.id);
	return db.emailMessage.create({
		data: {
			threadId: t.id,
			rfcMessageId: randomUUID(),
			direction: "INBOUND",
			sentAt: new Date(),
			syncedByUserId: source,
			fromEmail: "notice@example.test",
			recipients: [],
			subject: ns,
			body: "Sample form",
			syncs: { create: { source: "zoho", userId: source, inbox: true } },
			websiteInquiry: {
				create: {
					sourceOwnerId: source,
					template: "INQUIRY",
					receivedAt: new Date(),
					customerEmail: email,
					request: "sample request",
				},
			},
		},
	});
}
beforeAll(async () => {
	previousPolicy =
		(await db.accessPolicy.findUnique({ where: { id: "workspace" } }))
			?.enabled ?? null;
	await db.accessPolicy.upsert({
		where: { id: "workspace" },
		create: { id: "workspace", enabled: true },
		update: { enabled: true },
	});
	await db.accessRole.create({
		data: {
			id: ns,
			name: ns,
			grants: [
				{ resource: "mail", action: "read", scope: "own" },
				{ resource: "mail", action: "send", scope: "own" },
				{ resource: "mail", action: "share", scope: "own" },
			],
		},
	});
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test`, emailVerified: true },
		});
		await ensureWorkspaceMembership(id);
		await db.member.update({
			where: {
				organizationId_userId: { organizationId: "workspace", userId: id },
			},
			data: { role: "member" },
		});
		await db.accessMember.upsert({
			where: { userId: id },
			create: {
				userId: id,
				roleIds: [id === operator ? "access-inquiry-operations" : ns],
			},
			update: { roleIds: [id === operator ? "access-inquiry-operations" : ns] },
		});
		await db.mailboxAccount.create({
			data: {
				userId: id,
				provider: "IMAP",
				email: `${id}@example.test`,
				enabled: true,
			},
		});
	}
});
afterAll(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threadIds } } });
	await db.company.deleteMany({ where: { name: ns } });
	await db.emailSendAttempt.deleteMany({ where: { userId: { in: users } } });
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: ns } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	if (previousPolicy !== null)
		await db.accessPolicy.update({
			where: { id: "workspace" },
			data: { enabled: previousPolicy },
		});
});
test("未设置表单规则的新工作区仍按权限开放询盘", async () => {
	const result = await request(operator, "list", false, () =>
		service.list(operator, { status: "UNASSIGNED", page: 1 }),
	);
	expect(result).toMatchObject({ configured: false, total: 0 });
	await expect(
		request(a, "list", false, () =>
			service.list(a, { status: "UNASSIGNED", page: 1 }),
		),
	).rejects.toThrow("权限");
});

test("独立运营角色按邮件分配、改派、退回并保留原授权", async () => {
	const m = await form();
	const assign = (id: string, version: number) =>
		request(operator, "change", true, () =>
			service.change(operator, {
				messageId: m.id,
				version,
				ownerId: id,
				note: "territory",
				action: "ASSIGN",
			}),
		);
	await expect(service.detail(a, m.id)).rejects.toThrow();
	await expect(
		service.change(a, {
			messageId: m.id,
			version: 0,
			ownerId: b,
			action: "ASSIGN",
		}),
	).rejects.toThrow();
	expect(
		(
			await request(operator, "detail", false, () =>
				service.detail(operator, m.id),
			)
		).body,
	).toBe("Sample form");
	expect((await assign(a, 0)).status).toBe("ASSIGNED");
	const workload = (
		await request(operator, "members", false, () => service.members(operator))
	).find((row) => row.id === a);
	expect([workload?.pending, workload?.recentAssigned]).toEqual([1, 1]);
	const assigned = await request(operator, "list", false, () =>
		service.list(operator, { status: "ASSIGNED", page: 1 }),
	);
	expect(
		assigned.items.some((row) => row.messageId === m.id && row.ownerName === a),
	).toBe(true);
	expect((await service.getMine(a, m.id))?.note).toBe("territory");
	await db.emailMessage.update({
		where: { id: m.id },
		data: { autoResponse: true },
	});
	expect(
		await db.emailMessage.count({
			where: { id: m.id, ...replyQueueMessages(a) },
		}),
	).toBe(1);
	expect(
		(await db.mailWork.findUniqueOrThrow({ where: { threadId: m.threadId } }))
			.ownerId,
	).toBe(a);
	await expect(assign(b, 0)).rejects.toThrow();
	await db.mailboxShare.create({ data: { ownerId: source, recipientId: a } });
	try {
		await assign(b, 1);
		expect(
			await db.emailMessageSync.count({
				where: { messageId: m.id, userId: a, source: "crm-distribution" },
			}),
		).toBe(0);
		expect(
			await db.emailMessage.count({
				where: { id: m.id, ...readableMailMessages(a) },
			}),
		).toBe(1);
		expect(await service.getMine(a, m.id)).toBeNull();
		expect((await service.getMine(b, m.id))?.version).toBe(2);
		const ret = {
			messageId: m.id,
			version: 2,
			action: "RETURN" as const,
			note: "region",
		};
		await expect(service.change(a, ret)).rejects.toThrow();
		expect((await service.change(b, ret)).status).toBe("UNASSIGNED");
		expect(
			(await db.mailWork.findUniqueOrThrow({ where: { threadId: m.threadId } }))
				.ownerId,
		).toBeNull();
		await service.change(operator, {
			messageId: m.id,
			version: 3,
			action: "INVALID",
		});
		expect(
			(
				await service.change(operator, {
					messageId: m.id,
					version: 4,
					action: "RESTORE",
				})
			).status,
		).toBe("UNASSIGNED");
	} finally {
		await db.mailboxShare.deleteMany({
			where: { ownerId: source, recipientId: a },
		});
	}
});
test("进行中发送阻止改派，独立分发收据在改派后仍有效", async () => {
	const m = await form();
	await new MailSharingService(db).grantMessage(source, m.id, [
		{ userId: a, mailboxId: null },
	]);
	await service.change(operator, {
		messageId: m.id,
		version: 0,
		action: "ASSIGN",
		ownerId: a,
	});
	const attempt = await db.emailSendAttempt.create({
		data: {
			id: randomUUID(),
			userId: a,
			messageId: randomUUID(),
			snapshot: { originMessageId: m.id },
			outcome: "UNKNOWN",
		},
	});
	const reassign = {
		messageId: m.id,
		version: 1,
		action: "ASSIGN" as const,
		ownerId: b,
	};
	await expect(service.change(operator, reassign)).rejects.toThrow();
	await db.emailSendAttempt.update({
		where: { id: attempt.id },
		data: { outcome: "RELEASED" },
	});
	await service.change(operator, reassign);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: m.id, userId: a, source: "crm-distribution" },
		}),
	).toBe(1);
});
test("超时提醒只给当前负责人和分配人，已读按每次分配记录", async () => {
	const message = await form();
	const assign = (ownerId: string, version: number) =>
		service.change(operator, {
			messageId: message.id,
			version,
			ownerId,
			action: "ASSIGN",
		});
	const now = new Date();
	const hours = 24 * 3_600_000;
	await assign(a, 0);
	await db.websiteInquiry.update({
		where: { messageId: message.id },
		data: { assignedAt: new Date(now.getTime() - hours) },
	});
	const find = (id: string, clock = now) =>
		request(id, "unreadSummary", false, async () =>
			(await service.unreadSummary(id, clock)).items.find(
				(item) => item.messageId === message.id,
			),
		);
	expect(await find(a, new Date(now.getTime() - 1))).toBeUndefined();
	const reminder = await find(a);
	expect(reminder).toMatchObject({ messageId: message.id, version: 1 });
	expect(await find(operator)).toBeDefined();
	expect(await find(b)).toBeUndefined();
	if (!reminder) throw new Error("Missing fixture reminder");
	const setRead = (id: string) =>
		request(id, "markReminderRead", true, () =>
			service.markReminderRead(id, reminder),
		);
	expect(await setRead(b)).toEqual({ marked: false });
	expect(await setRead(a)).toEqual({ marked: true });
	expect(await find(a)).toBeUndefined();
	expect(await find(operator)).toBeDefined();
	expect(await setRead(operator)).toEqual({ marked: true });
	const readDetail = (id: string) =>
		request(id, "reminderDetail", false, () =>
			service.reminderDetail(id, message.id),
		);
	expect((await readDetail(a)).messageId).toBe(message.id);
	await expect(readDetail(b)).rejects.toThrow("询盘不存在");
	await assign(b, 1);
	const reassigned = await db.websiteInquiry.findUniqueOrThrow({
		where: { messageId: message.id },
	});
	const nextDeadline = new Date(
		(reassigned.assignedAt?.getTime() ?? 0) + hours,
	);
	expect(
		await find(operator, new Date(nextDeadline.getTime() - 1)),
	).toBeUndefined();
	expect(await find(operator, nextDeadline)).toMatchObject({ version: 2 });
	expect(await find(b, nextDeadline)).toMatchObject({ version: 2 });
	expect(await find(a, nextDeadline)).toBeUndefined();
	expect(await setRead(operator)).toEqual({ marked: false });
});
test("铃铛可以打开全部超时询盘，超过 30 条也不会省略", async () => {
	const ids = [];
	for (let n = 0; n < 31; n++) ids.push((await form()).id);
	await db.websiteInquiry.updateMany({
		where: { messageId: { in: ids } },
		data: {
			status: "ASSIGNED",
			ownerId: a,
			assignedAt: new Date(Date.now() - 25 * 3_600_000),
		},
	});
	const summary = await request(operator, "unreadSummary", false, () =>
		service.unreadSummary(operator),
	);
	expect(summary.items).toHaveLength(summary.count);
	expect(summary.items.map((item) => item.messageId)).toEqual(
		expect.arrayContaining(ids),
	);
});

test("负责人候选需要邮件读写权限，分配提交重新核验权限", async () => {
	const readOnly = `${ns}-mail-read`;
	await db.accessRole.create({
		data: {
			id: readOnly,
			name: readOnly,
			grants: [{ resource: "mail", action: "read", scope: "own" }],
		},
	});
	const setRoles = (userId: string, roleId: string) =>
		db.accessMember.update({ where: { userId }, data: { roleIds: [roleId] } });
	const message = await form();
	try {
		await setRoles(a, readOnly);
		const members = await request(operator, "members", false, () =>
			service.members(operator),
		);
		expect(members.some((person) => person.id === a)).toBe(false);
		expect(members.some((person) => person.id === b)).toBe(true);
		await setRoles(b, readOnly);
		await expect(
			request(operator, "change", true, () =>
				service.change(operator, {
					messageId: message.id,
					version: 0,
					ownerId: b,
					action: "ASSIGN",
				}),
			),
		).rejects.toMatchObject({ status: 403 });
		expect(
			await db.websiteInquiry.findUnique({ where: { messageId: message.id } }),
		).toMatchObject({ status: "UNASSIGNED", ownerId: null, version: 0 });
	} finally {
		await setRoles(a, ns);
		await setRoles(b, ns);
		await db.accessRole.delete({ where: { id: readOnly } });
	}
});
test("询盘可按中文、英文、邮箱、主题及负责人组合搜索", async () => {
	const first = await form("sales@desert.example.test");
	const other = await form("other@desert.example.test");
	await db.websiteInquiry.update({
		where: { messageId: first.id },
		data: {
			customerName: "张客户",
			companyName: "DESERT Trading",
			request: "玻璃器皿 10_000",
		},
	});
	await db.emailMessage.update({
		where: { id: first.id },
		data: { subject: "Glassware Ref 7" },
	});
	await db.websiteInquiry.update({
		where: { messageId: other.id },
		data: { status: "REPLIED", ownerId: b },
	});
	await service.change(operator, {
		messageId: first.id,
		version: 0,
		ownerId: a,
		action: "ASSIGN",
	});
	const search = (
		q: string,
		ownerId?: string,
		status: "ASSIGNED" | "REPLIED" = "ASSIGNED",
	) =>
		request(operator, "list", false, () =>
			service.list(operator, { status, page: 1, q, ownerId }),
		);
	for (const q of [
		"张客户",
		"desert trAding",
		"sales@DEsert",
		"玻璃器皿",
		"GLASSWARE ref",
		"10_000",
	])
		expect((await search(q, a)).items.map((item) => item.messageId)).toEqual([
			first.id,
		]);
	expect((await search("10%000", a)).total).toBe(0);
	expect((await search("@desert", b)).total).toBe(0);
	expect(
		(await search("@desert", b, "REPLIED")).items.map((item) => item.messageId),
	).toEqual([other.id]);
	const people = await request(operator, "owners", false, () =>
		service.owners(operator),
	);
	expect(people.map((person) => person.id)).toEqual(
		expect.arrayContaining([a, b]),
	);
	await expect(
		request(a, "owners", false, () => service.owners(a)),
	).rejects.toThrow("权限");
});

test("精确联系人、企业域名、公海和未知地址使用不同标签", async () => {
	const company = await db.company.create({
		data: {
			name: ns,
			domain: `${ns}.example.test`,
			email: formEmail,
			ownerId: a,
			contacts: {
				create: { firstName: "Buyer", email: `contact@${ns}.example.test` },
			},
		},
	});
	const match = async (email: string | null) =>
		service.detail(operator, (await form(email)).id);
	expect((await match(`contact@${ns}.example.test`)).matchLabel).toBe(
		`老客户（归属 ${a}）`,
	);
	expect((await match(`other@${ns}.example.test`)).matchLabel).toBe(
		"可能为同一公司",
	);
	expect((await match(`other-${ns}@gmail.com`)).matchLabel).toBe("新线索");
	expect((await match(null)).matchLabel).toBe("待核对");
	await db.company.update({
		where: { id: company.id },
		data: { poolState: "PUBLIC", ownerId: null, poolEnteredAt: new Date() },
	});
	expect((await match(formEmail)).matchLabel).toBe("公海客户");
});
