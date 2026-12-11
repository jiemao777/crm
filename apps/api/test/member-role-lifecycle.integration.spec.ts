import { beforeAll, expect, test } from "bun:test";
import { auth } from "@crm/auth";
import { db } from "@crm/db";
import { hashPassword } from "better-auth/crypto";
import { AccessService } from "../src/access/access.service";
import { AccessAccountsService } from "../src/access/access-accounts.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

const access = new AccessService(db);
const accounts = new AccessAccountsService(db);
const user = "role-test-user";
const admin = "role-test-admin";
const owner = "role-test-owner";
const policy = { id: "workspace" };
const password = "Fixture-pass-123";
const assignment = async (userId: string, roleIds: string[]) => {
	const current = await db.accessMember.findUnique({ where: { userId } });
	return access.assign(owner, {
		userId,
		roleIds,
		version: current?.version ?? 0,
		teamIds: [],
	});
};
beforeAll(async () => {
	await createOwnedCustomerWorkspace();
	for (const [id, role] of [
		[owner, "owner"],
		[admin, "admin"],
		[user, "member"],
	] as const) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.com`, emailVerified: true },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: policy.id,
				role,
				createdAt: new Date(),
			},
		});
	}
	await access.initialize(owner);
	await db.accessPolicy.update({ where: policy, data: { enabled: true } });
});

test("改名遵守工作区和所有者边界，审计前后姓名", async () => {
	const email = `${user}@example.com`;
	await accounts.rename(admin, { userId: user, name: "  张三  " });
	expect(await db.user.findUnique({ where: { id: user } })).toMatchObject({
		name: "张三",
		email,
	});
	expect(
		await db.accessAudit.findFirst({
			where: { action: "user.rename", targetId: user },
		}),
	).toMatchObject({
		actorId: admin,
		before: { name: user },
		after: { name: "张三" },
	});
	for (const name of [" ", "名".repeat(101)])
		await expect(
			accounts.rename(admin, { userId: user, name }),
		).rejects.toThrow();
	await expect(
		accounts.rename(admin, { userId: owner, name: "新姓名" }),
	).rejects.toThrow("所有者");
	await expect(
		accounts.rename(user, { userId: user, name: "新姓名" }),
	).rejects.toThrow();
	await expect(
		accounts.rename(owner, { userId: "outside", name: "新姓名" }),
	).rejects.toThrow("成员不存在");
	await accounts.rename(owner, { userId: admin, name: "管理员" });
});

test("隐藏保留原授权，拒绝新分配、建号和邀请，可恢复，并校验版本与管理员", async () => {
	const role = await access.saveRole(owner, {
		name: "隐藏测试",
		version: 0,
		grants: [{ resource: "contact", scope: "own", action: "read" }],
	});
	await assignment(user, [role.id]);
	const before = await access.effective(user);
	const version = (await db.accessPolicy.findUniqueOrThrow({ where: policy }))
		.version;
	const target = { id: role.id, version: role.version };
	await expect(
		access.changeRole(user, { ...target, hidden: true }),
	).rejects.toThrow();
	await access.changeRole(admin, { ...target, hidden: true });
	expect((await access.effective(user)).grants).toEqual(before.grants);
	expect(
		(await db.accessPolicy.findUniqueOrThrow({ where: policy })).version,
	).toEqual(version + 1);
	await expect(
		access.changeRole(admin, { ...target, hidden: false }),
	).rejects.toThrow("刷新");
	await assignment(user, [role.id]);
	await expect(assignment(owner, [role.id])).rejects.toThrow("隐藏");
	const invite = {
		email: "role-invite@example.com",
		roleIds: [role.id],
		teamIds: [],
	};
	await expect(access.invite(owner, invite)).rejects.toThrow("隐藏");
	await expect(
		accounts.create(owner, { ...invite, password, name: "测试" }),
	).rejects.toThrow("隐藏");
	await db.user.update({
		where: { id: user },
		data: { disabledAt: new Date() },
	});
	await expect(
		access.changeRole(owner, { ...target, version: 1 }),
	).rejects.toThrow("成员");
	await assignment(user, []);
	await db.user.update({ where: { id: user }, data: { disabledAt: null } });
	await access.changeRole(admin, { ...target, version: 1, hidden: false });
	await access.invite(owner, invite);
	await db.accessInvitation.update({
		where: { email: invite.email },
		data: { expiresAt: new Date(0) },
	});
	await expect(
		access.changeRole(owner, { ...target, version: 2 }),
	).rejects.toThrow("邀请");
	await db.accessInvitation.update({
		where: { email: invite.email },
		data: { acceptedAt: new Date() },
	});
	await db.accessRoleFieldPolicy.create({
		data: { roleId: role.id, rules: { company: {}, customer_pool: {} } },
	});
	await expect(
		access.changeRole(user, { ...target, version: 2 }),
	).rejects.toThrow();
	await access.changeRole(owner, { ...target, version: 2 });
	expect(
		await db.accessRoleFieldPolicy.count({ where: { roleId: role.id } }),
	).toBe(0);
	expect(
		(
			await db.accessInvitation.findUniqueOrThrow({
				where: { email: invite.email },
			})
		).roleIds,
	).toEqual([]);
	expect(
		await db.accessAudit.findFirst({
			where: { action: "role.delete", targetId: role.id },
		}),
	).toMatchObject({
		before: {
			grants: role.grants,
			fieldPolicy: {
				roleId: role.id,
				rules: { company: {}, customer_pool: {} },
				version: 1,
				updatedAt: expect.any(String),
			},
		},
	});
});

test("任务规则阻止删除，并发分配与删除只能成功一项", async () => {
	const role = await access.saveRole(owner, {
		name: "并发测试",
		version: 0,
		grants: [],
	});
	const target = { id: role.id, version: 0 };
	const base = {
		name: "测试规则",
		description: "",
		enabled: false,
		roleIds: [role.id],
		target: {},
		createdById: owner,
		configuredById: owner,
		executorMode: "ROLE" as const,
	};
	const follow = await db.customerFollowTaskRule.create({
		data: { ...base, days: 2, reminderDays: 1 },
	});
	await expect(access.changeRole(owner, target)).rejects.toThrow(
		"跟进任务规则",
	);
	await db.customerFollowTaskRule.delete({ where: { id: follow.id } });
	const reply = await db.customerMailReplyTaskRule.create({
		data: {
			...base,
			deadlineMinutes: 60,
			reminderMinutes: 20,
			effectiveTime: {},
			filterAutoReplies: true,
		},
	});
	await expect(access.changeRole(owner, target)).rejects.toThrow(
		"回复任务规则",
	);
	await db.customerMailReplyTaskRule.delete({ where: { id: reply.id } });
	const results = await Promise.allSettled([
		access.changeRole(owner, target),
		assignment(user, [role.id]),
	]);
	expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(1);
	const exists = !!(await db.accessRole.findUnique({ where: { id: role.id } }));
	expect(
		(
			await db.accessMember.findUniqueOrThrow({ where: { userId: user } })
		).roleIds.includes(role.id),
	).toBe(exists);
});

test("无邀请登录只授予可见且存在的销售角色，初始化不复活已删角色", async () => {
	const login = async (id: string, expectedStatus = 200) => {
		const email = `${id}@example.com`;
		await db.user.create({
			data: { id, name: id, email, emailVerified: true },
		});
		await db.account.create({
			data: {
				id,
				accountId: id,
				userId: id,
				providerId: "credential",
				password: await hashPassword(password),
				updatedAt: new Date(),
			},
		});
		const response = await auth.api.signInEmail({
			body: { email, password },
			asResponse: true,
		});
		expect(response.status).toBe(expectedStatus);
		return (await db.accessMember.findUnique({ where: { userId: id } }))
			?.roleIds;
	};
	expect(await login("visible-sales-login")).toEqual(["access-sales"]);
	await assignment("visible-sales-login", []);
	const invite = await access.invite(owner, {
		email: "hidden-invited@example.com",
		roleIds: ["access-sales"],
		teamIds: [],
	});
	await access.changeRole(owner, {
		id: "access-sales",
		version: 0,
		hidden: true,
	});
	expect(await login("hidden-sales-login")).toEqual([]);
	expect(await login("hidden-invited", 403)).toBeUndefined();
	expect(
		(await db.accessInvitation.findUniqueOrThrow({ where: { id: invite.id } }))
			.acceptedAt,
	).toBeNull();
	await db.accessInvitation.delete({ where: { id: invite.id } });
	await access.changeRole(owner, { id: "access-sales", version: 1 });
	await access.initialize(owner);
	expect(
		await db.accessRole.findUnique({ where: { id: "access-sales" } }),
	).toBeNull();
	expect(await login("missing-sales-login")).toEqual([]);
	await expect(
		access.changeRole(owner, { id: "access-legacy", version: 0 }),
	).rejects.toThrow("兼容");
	await expect(
		access.changeRole(owner, { id: "access-legacy", version: 0, hidden: true }),
	).rejects.toThrow("兼容");
});
