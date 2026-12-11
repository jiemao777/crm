import { parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { parseGrants } from "../src/access-policy";
import { recordRoleDeletion, roleSnapshot } from "../src/access-role-lifecycle";
import {
	COMPANY_FIELD_CATALOG,
	FIELD_ACTIONS,
} from "../src/customer-field-access";
import { type Prisma, PrismaClient } from "../src/generated/prisma/client";
import { WORKSPACE_ID } from "../src/workspace";
import {
	CleanupConflict,
	type CleanupRole,
	planCleanup,
} from "./role-cleanup-plan";

const actorId = "system:role-cleanup";
const action = "role.cleanup.complete";
const fieldMap = z.record(z.string(), z.array(z.enum(FIELD_ACTIONS)));
const fields = z
	.object({ company: fieldMap, customer_pool: fieldMap })
	.strict();

export async function cleanup(
	tx: Prisma.TransactionClient,
	apply: boolean,
	report: (value: unknown) => void,
	confirmSalesFieldChanges = false,
) {
	if (apply) {
		await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtext('customer-builtin-field-policy'))`;
		await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
		await tx.$queryRaw`SELECT id FROM "accessRole" ORDER BY id FOR UPDATE`;
		await tx.$executeRaw`LOCK TABLE "accessRole", "accessMember", "accessInvitation", "customerFollowTaskRule", "customerMailReplyTaskRule" IN SHARE ROW EXCLUSIVE MODE`;
		await tx.$executeRaw`LOCK TABLE "member", "accessRoleFieldPolicy", "customerBuiltinFieldPolicy", "customerFieldDefinition" IN SHARE MODE`;
	} else {
		await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
	}
	const policy = await tx.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (!policy) throw new CleanupConflict("工作区尚未初始化权限策略");
	const rows = await tx.accessRole.findMany({
		include: { fieldPolicy: true },
		orderBy: { name: "asc" },
	});
	const roles: CleanupRole[] = rows.map((row) => {
		try {
			return {
				id: row.id,
				name: row.name,
				hidden: row.hidden,
				grants: parseGrants(row.grants),
				fields: row.fieldPolicy ? fields.parse(row.fieldPolicy.rules) : null,
			};
		} catch {
			throw new CleanupConflict(
				`角色「${row.name}」含有无效的 grants 或字段权限：${JSON.stringify({ grants: row.grants, fields: row.fieldPolicy?.rules })}`,
			);
		}
	});
	const people = await tx.member.findMany({
		where: { organizationId: WORKSPACE_ID },
		select: {
			userId: true,
			role: true,
			user: { select: { name: true, disabledAt: true } },
		},
		orderBy: { userId: "asc" },
	});
	const assignments = await tx.accessMember.findMany();
	const byMember = new Map(assignments.map((row) => [row.userId, row]));
	const users = new Set(people.map((row) => row.userId));
	for (const row of assignments)
		if (!users.has(row.userId) && row.roleIds.length)
			throw new CleanupConflict(`角色分配找不到工作区成员：${row.userId}`);
	const uses: Record<string, string[]> = Object.create(null);
	const record = (label: string, list: { id: string; roleIds: string[] }[]) => {
		for (const row of list)
			for (const id of row.roleIds) {
				uses[id] ??= [];
				uses[id].push(`${label} ${row.id}`);
			}
	};
	const select = { id: true, roleIds: true };
	record(
		"未接受的邀请",
		await tx.accessInvitation.findMany({ where: { acceptedAt: null }, select }),
	);
	record(
		"客户跟进任务规则",
		await tx.customerFollowTaskRule.findMany({ select }),
	);
	record(
		"邮件回复任务规则",
		await tx.customerMailReplyTaskRule.findMany({ select }),
	);
	const completed = !!(await tx.accessAudit.findFirst({
		where: { actorId, action, targetId: WORKSPACE_ID },
	}));
	const custom = await tx.customerFieldDefinition.findMany({
		where: { visible: true },
		select: { id: true },
	});
	const hiddenFields = await tx.customerBuiltinFieldPolicy.findMany({
		where: { visible: false },
		select: { fieldKey: true },
	});
	const fieldKeys = [
		...COMPANY_FIELD_CATALOG.map(([key]) => key),
		...custom.map((row) => `custom_${row.id}`),
	];
	const plan = planCleanup(
		roles,
		people.map((row) => ({
			userId: row.userId,
			name: row.user.name,
			disabled: !!row.user.disabledAt,
			systemRole: row.role,
			roleIds: byMember.get(row.userId)?.roleIds ?? [],
		})),
		uses,
		completed,
		{
			keys: fieldKeys,
			hidden: hiddenFields.map((row) => row.fieldKey),
			enabled: policy.enabled,
		},
	);
	const snapshots = new Map(rows.map((row) => [row.id, roleSnapshot(row)]));
	const deletedFieldPolicies = plan.retiring.flatMap((role) => {
		const config = snapshots.get(role.id)?.fieldPolicy;
		return config ? [{ roleName: role.name, ...config }] : [];
	});
	const requiresSalesFieldConfirmation = plan.assignments.some(
		(row) => row.salesFieldDifferences.length,
	);
	report({
		deletedFieldPolicies,
		requiresSalesFieldConfirmation,
		roles: plan.roles,
		members: plan.assignments,
		salesFieldDifferences: plan.fieldDiff,
		skipped: plan.skipped,
		errors: plan.errors,
	});
	if (plan.errors.length) throw new CleanupConflict(plan.errors.join("\n"));
	if (apply && requiresSalesFieldConfirmation && !confirmSalesFieldChanges)
		throw new CleanupConflict(
			"成员有效字段权限将变化，请核对逐人差异，确认后另加 --confirm-sales-field-changes",
		);
	if (!apply || (!plan.create && !plan.hide.length)) return;
	if (plan.create) {
		const { id, name, grants, fields } = plan.create;
		await tx.accessRole.create({
			data: {
				id,
				name,
				grants,
				...(fields ? { fieldPolicy: { create: { rules: fields } } } : {}),
			},
		});
		await tx.accessAudit.create({
			data: {
				actorId,
				action: "role.save",
				targetId: id,
				after: { name, grants, fields },
			},
		});
	}
	const changed = plan.assignments.filter((row) => row.before !== row.after);
	for (const row of changed) {
		const previous = byMember.get(row.userId)!;
		await tx.accessMember.update({
			where: { userId: row.userId, version: previous.version },
			data: { roleIds: row.after, version: { increment: 1 } },
		});
		await tx.accessAudit.create({
			data: {
				actorId,
				action: "member.assign",
				targetId: row.userId,
				before: { roleIds: row.before },
				after: { roleIds: row.after },
			},
		});
	}
	await tx.agentTask.updateMany({
		where: {
			userId: { in: changed.map((row) => row.userId) },
			finishedAt: null,
		},
		data: {
			finishedAt: new Date(),
			outcome: "Cancelled: permissions changed.",
		},
	});
	for (const role of plan.retiring) {
		await recordRoleDeletion(tx, role.id, role.name);
		await tx.accessRole.delete({
			where: { id: role.id, version: snapshots.get(role.id)!.version },
		});
		await tx.accessAudit.create({
			data: {
				actorId,
				action: "role.delete",
				targetId: role.id,
				before: snapshots.get(role.id)!,
				after: { removed: true },
			},
		});
	}
	for (const role of plan.hide) {
		await tx.accessRole.update({
			where: { id: role.id, version: snapshots.get(role.id)!.version },
			data: { hidden: true, version: { increment: 1 } },
		});
		await tx.accessAudit.create({
			data: {
				actorId,
				action: "role.hide",
				targetId: role.id,
				before: { hidden: false },
				after: { hidden: true },
			},
		});
	}
	await tx.accessPolicy.update({
		where: { id: WORKSPACE_ID },
		data: { version: { increment: 1 } },
	});
	await tx.accessAudit.create({
		data: { actorId, action, targetId: WORKSPACE_ID },
	});
}

async function main() {
	let args: ReturnType<typeof readOptions>;
	try {
		args = readOptions();
	} catch {
		throw new CleanupConflict(
			"用法：bun packages/db/scripts/cleanup-access-roles.ts --database-url <PostgreSQL URL> [--apply [--confirm-sales-field-changes]]",
		);
	}
	const url =
		args["database-url"] && URL.canParse(args["database-url"])
			? new URL(args["database-url"])
			: null;
	if (
		!url ||
		!["postgres:", "postgresql:"].includes(url.protocol) ||
		!url.hostname ||
		url.pathname.length < 2 ||
		[
			"host",
			"hostaddr",
			"port",
			"dbname",
			"database",
			"service",
			"options",
		].some((key) => url.searchParams.has(key)) ||
		url.hash
	)
		throw new CleanupConflict(
			"请显式提供包含主机和库名的 PostgreSQL URL，不能通过参数改写目标库或连接路径",
		);
	console.log(
		JSON.stringify({
			mode: args.apply ? "apply" : "dry-run",
			host: url.host,
			database: url.pathname.slice(1),
		}),
	);
	const client = new PrismaClient({
		adapter: new PrismaPg({ connectionString: url.href }),
		log: [],
	});
	try {
		await client.$transaction(
			(tx) =>
				cleanup(
					tx,
					!!args.apply,
					(value) => console.log(JSON.stringify(value, null, 2)),
					args["confirm-sales-field-changes"],
				),
			{ timeout: 120_000 },
		);
		console.log(args.apply ? "整理事务已提交" : "预演完成，未写入");
	} finally {
		await client.$disconnect();
	}
}

function readOptions() {
	return parseArgs({
		options: {
			"database-url": { type: "string" },
			apply: { type: "boolean" },
			"confirm-sales-field-changes": { type: "boolean" },
		},
		strict: true,
	}).values;
}

if (import.meta.main)
	main().catch((error) => {
		console.error(
			error instanceof CleanupConflict
				? error.message
				: "数据库操作失败，未完成整理。请检查连接、迁移状态及并发修改。",
		);
		process.exitCode = 1;
	});
