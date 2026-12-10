import { expect, test } from "bun:test";
import { cleanup } from "../scripts/cleanup-access-roles";
import { expected, reviewNames } from "../scripts/role-cleanup-baseline";
import { db } from "../src/client";
import { isOwnedTestDatabase } from "../src/owned-test-database";
import { WORKSPACE_ID } from "../src/workspace";

if (!isOwnedTestDatabase()) throw new Error("需要隔离测试库");

test("整理事务预演、引用拒绝、实际应用与幂等", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "测试",
			slug: "test",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	const ids: Record<string, string> = {};
	for (const [name, grants] of Object.entries(expected)) {
		const row = await db.accessRole.upsert({
			where: { name },
			update: { grants },
			create: {
				name,
				grants,
				...(name === "销售人员" ? { id: "access-sales" } : {}),
			},
		});
		ids[name] = row.id;
	}
	const id = "cleanup-member";
	await db.user.create({
		data: {
			id,
			name: "停用成员",
			email: "cleanup@example.com",
			disabledAt: new Date(),
		},
	});
	await db.member.create({
		data: {
			id,
			userId: id,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	const roleIds = [...reviewNames, "销售人员"].map((name) => ids[name]);
	await db.accessMember.create({ data: { userId: id, roleIds } });
	const archivedRules = { company: { city: ["read"] }, customer_pool: {} };
	for (const name of [...reviewNames, "销售人员"])
		await db.accessRoleFieldPolicy.create({
			data: { roleId: ids[name], rules: archivedRules },
		});
	let report: unknown;
	const execute = (apply: boolean, confirmed = false) =>
		db.$transaction((tx) =>
			cleanup(
				tx,
				apply,
				(value) => {
					report = value;
				},
				confirmed,
			),
		);
	const snapshot = async () =>
		JSON.stringify(
			await Promise.all([
				db.accessRole.findMany({ orderBy: { id: "asc" } }),
				db.accessMember.findMany(),
				db.accessRoleFieldPolicy.findMany({ orderBy: { roleId: "asc" } }),
				db.accessPolicy.findMany(),
				db.accessAudit.count(),
			]),
		);
	const original = await snapshot();
	await execute(false);
	expect(report).toMatchObject({
		requiresSalesFieldConfirmation: true,
		deletedFieldPolicies: expect.arrayContaining([
			expect.objectContaining({
				roleId: ids.销售人员,
				rules: archivedRules,
			}),
		]),
		members: [
			expect.objectContaining({
				userId: id,
				salesFieldDifferences: expect.arrayContaining([
					expect.objectContaining({
						object: "company",
						key: "city",
						added: ["create", "update", "export"],
					}),
				]),
			}),
		],
	});
	expect(await snapshot()).toBe(original);
	const invite = await db.accessInvitation.create({
		data: {
			email: "blocked@example.com",
			roleIds: [ids.跟单],
			expiresAt: new Date(0),
		},
	});
	await expect(execute(true)).rejects.toThrow("邀请");
	expect(await snapshot()).toBe(original);
	await db.accessInvitation.delete({ where: { id: invite.id } });
	await expect(execute(true)).rejects.toThrow("--confirm-sales-field-changes");
	expect(await snapshot()).toBe(original);
	await execute(true, true);
	expect(
		await db.accessAudit.findFirst({
			where: { action: "role.delete", targetId: ids.销售人员 },
		}),
	).toMatchObject({
		before: {
			grants: expected.销售人员,
			fieldPolicy: {
				roleId: ids.销售人员,
				rules: archivedRules,
				version: 1,
				updatedAt: expect.any(String),
			},
		},
	});
	expect(
		(
			await db.accessRoleFieldPolicy.findUniqueOrThrow({
				where: { roleId: "access-archive-review" },
			})
		).rules,
	).toMatchObject({ company: { city: ["read"] } });
	expect(
		(await db.accessMember.findUniqueOrThrow({ where: { userId: id } }))
			.roleIds,
	).toEqual(["access-archive-review", ids.普通用户]);
	expect(
		(await db.accessPolicy.findUniqueOrThrow({ where: { id: WORKSPACE_ID } }))
			.deletedDefaultRoleIds,
	).toEqual(
		expect.arrayContaining(["access-sales", "access-manager", "access-shared"]),
	);
	const final = await snapshot();
	await execute(true);
	expect(await snapshot()).toBe(final);
});
