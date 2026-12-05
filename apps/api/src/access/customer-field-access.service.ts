import type { Db } from "@crm/db";
import {
	type AccessGrant,
	grantScopes,
	parseGrants,
} from "@crm/db/access-policy";
import {
	COMPANY_FIELD_CATALOG,
	type EffectiveFields,
	FIELD_ACTIONS,
	FIXED_BUILTIN_FIELDS,
	type FieldRules,
	fieldAllowed,
	fieldExportKeys,
	LOCKED_FIELDS,
	mergeFieldRoles,
	REQUIRED_BUILTIN_FIELDS,
} from "@crm/db/customer-field-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { requireWorkspaceAdmin, requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";

const rules = z
	.object({
		company: z.record(z.string(), z.array(z.enum(FIELD_ACTIONS)).max(4)),
		customer_pool: z.record(z.string(), z.array(z.enum(FIELD_ACTIONS)).max(4)),
	})
	.strict();
export const saveFieldPolicyInput = z
	.object({
		roleId: z.string().min(1),
		roleVersion: z.number().int().nonnegative(),
		version: z.number().int().nonnegative(),
		rules,
	})
	.strict();
export const readFieldPolicyInput = z
	.object({ roleId: z.string().min(1) })
	.strict();
export const saveBuiltinFieldInput = z
	.object({
		key: z.string().min(1).max(80),
		version: z.number().int().nonnegative(),
		visible: z.boolean(),
		required: z.boolean(),
	})
	.strict();

@Injectable()
export class CustomerFieldAccessService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	async available() {
		if (typeof this.db.$queryRaw !== "function") return false;
		const [row] = await this.db.$queryRaw<
			Array<{ available: boolean }>
		>`SELECT to_regclass('"accessRoleFieldPolicy"') IS NOT NULL AS available`;
		return !!row?.available;
	}
	async builtinAvailable() {
		if (
			!this.db.customerBuiltinFieldPolicy?.findMany ||
			typeof this.db.$queryRaw !== "function"
		)
			return false;
		const [row] = await this.db.$queryRaw<
			Array<{ available: boolean }>
		>`SELECT to_regclass('"customerBuiltinFieldPolicy"') IS NOT NULL AS available`;
		return !!row?.available;
	}
	async builtinRules() {
		return (await this.builtinAvailable())
			? this.db.customerBuiltinFieldPolicy.findMany({
					select: {
						fieldKey: true,
						visible: true,
						required: true,
						version: true,
					},
				})
			: [];
	}
	async catalog(
		builtin?: Awaited<ReturnType<CustomerFieldAccessService["builtinRules"]>>,
	) {
		const required = new Set(
			(builtin ?? (await this.builtinRules()))
				.filter((row) => row.required)
				.map((row) => row.fieldKey),
		);
		const custom = await this.db.customerFieldDefinition.findMany({
			where: { visible: true },
			select: { id: true, name: true, required: true, version: true },
			orderBy: [{ position: "asc" }, { id: "asc" }],
		});
		return [
			...COMPANY_FIELD_CATALOG.map(([key, name, english]) => ({
				key: String(key),
				name: String(name),
				english: String(english),
				locked: LOCKED_FIELDS.has(key),
				required: key === "name" || required.has(key),
			})),
			...custom.map((field) => ({
				key: `custom_${field.id}`,
				name: field.name,
				english: field.name,
				locked: false,
				required: field.required,
			})),
		];
	}
	async effective(
		userId: string,
		builtin?: Awaited<ReturnType<CustomerFieldAccessService["builtinRules"]>>,
		systemRole?: Awaited<ReturnType<typeof requireWorkspaceRole>>,
	): Promise<EffectiveFields | undefined> {
		builtin ??= await this.builtinRules();
		const role = await this.roleFields(userId, builtin, systemRole);
		const hidden = builtin.filter((row) => !row.visible);
		if (!hidden.length) return role;
		let policy = role;
		if (!policy) {
			const keys = (await this.catalog(builtin)).map((field) => field.key);
			policy = mergeFieldRoles(
				keys.concat(
					keys
						.filter((key) => key.startsWith("custom_"))
						.map((key) => `contact.${key}`),
				),
				[null],
			);
		}
		for (const { fieldKey } of hidden) {
			policy.company[fieldKey] = [];
			policy.customer_pool[fieldKey] = [];
		}
		policy.workspaceHidden = hidden.map(({ fieldKey }) => fieldKey);
		return policy;
	}
	private async roleFields(
		userId: string,
		builtin: Awaited<ReturnType<CustomerFieldAccessService["builtinRules"]>>,
		systemRole?: Awaited<ReturnType<typeof requireWorkspaceRole>>,
	) {
		systemRole ??= await requireWorkspaceRole(this.db, userId);
		if (["owner", "admin"].includes(systemRole)) return undefined;
		const policy = await this.db.accessPolicy.findUnique({
			where: { id: WORKSPACE_ID },
		});
		if (!policy?.enabled || !(await this.available())) return undefined;
		const member = await this.db.accessMember.findUnique({ where: { userId } });
		const roles = await this.db.accessRole.findMany({
			where: { id: { in: member?.roleIds ?? [] } },
			select: { id: true },
		});
		const policies = await this.db.accessRoleFieldPolicy.findMany({
			where: { roleId: { in: roles.map((role) => role.id) } },
		});
		const byRole = new Map(
			policies.map((row) => [row.roleId, rules.parse(row.rules) as FieldRules]),
		);
		const result = mergeFieldRoles(
			(await this.catalog(builtin)).map((field) => field.key),
			roles.map((role) => byRole.get(role.id) ?? null),
		);
		return [result.company, result.customer_pool].every((object) =>
			Object.values(object).every((actions) => actions.length === 4),
		)
			? undefined
			: result;
	}
	async mine(userId: string) {
		const builtin = await this.builtinRules();
		return {
			available: await this.available(),
			fields: await this.catalog(builtin),
			policy: (await this.effective(userId, builtin)) ?? null,
			builtinRequired: builtin
				.filter((row) => row.required)
				.map((row) => row.fieldKey),
		};
	}
	async fieldDisplay(userId: string) {
		await requireWorkspaceAdmin(this.db, userId);
		const available = await this.builtinAvailable();
		const records = new Map(
			(await this.builtinRules()).map((row) => [row.fieldKey, row]),
		);
		const fields = COMPANY_FIELD_CATALOG.map(([key, name, english]) => {
			const stored = records.get(key);
			return {
				key: String(key),
				name: String(name),
				english: String(english),
				section: key.startsWith("contact.")
					? ("contact" as const)
					: ("company" as const),
				editable: !FIXED_BUILTIN_FIELDS.has(key),
				canRequire: REQUIRED_BUILTIN_FIELDS.has(key),
				required: stored?.required ?? key === "name",
				visible: stored?.visible ?? true,
				version: stored?.version ?? 0,
			};
		});
		fields.push({
			key: "contact.firstName",
			name: "联系人名",
			english: "Contact first name",
			section: "contact",
			editable: false,
			canRequire: false,
			required: false,
			visible: true,
			version: 0,
		});
		const custom = await this.db.customerFieldDefinition.findMany({
			orderBy: [{ position: "asc" }, { id: "asc" }],
			select: {
				id: true,
				name: true,
				required: true,
				visible: true,
				editable: true,
				position: true,
				type: true,
				version: true,
			},
		});
		return { available, fields, custom };
	}
	async saveBuiltin(
		userId: string,
		input: z.infer<typeof saveBuiltinFieldInput>,
	) {
		await requireWorkspaceAdmin(this.db, userId);
		if (!(await this.builtinAvailable()))
			throw new BadRequestException("内置字段配置尚未安装");
		const field = COMPANY_FIELD_CATALOG.find(([key]) => key === input.key);
		if (!field || FIXED_BUILTIN_FIELDS.has(input.key))
			throw new BadRequestException("此字段受系统保护");
		if (
			input.required &&
			(!input.visible || !REQUIRED_BUILTIN_FIELDS.has(input.key))
		)
			throw new BadRequestException("此字段不能设为必填");
		return this.db.$transaction(async (transaction) => {
			const tx = transaction as Db;
			await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('customer-builtin-field-policy'))`;
			await requireWorkspaceAdmin(tx, userId);
			const before = await tx.customerBuiltinFieldPolicy.findUnique({
				where: { fieldKey: input.key },
			});
			if ((before?.version ?? 0) !== input.version)
				throw new ConflictException("字段配置已更新，请刷新后重试");
			if (input.required) await assertBuiltinCreateGrants(tx, input.key);
			const changes = { visible: input.visible, required: input.required };
			const saved = await tx.customerBuiltinFieldPolicy.upsert({
				where: { fieldKey: input.key },
				create: { fieldKey: input.key, ...changes },
				update: { ...changes, version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer.builtin_field.save",
					targetId: input.key,
					before: before
						? { visible: before.visible, required: before.required }
						: undefined,
					after: changes,
				},
			});
			return { version: saved.version };
		});
	}
	async assertRoleGrants(
		roleId: string,
		roleName: string,
		grants: AccessGrant[],
	) {
		const required = (await this.builtinRules()).filter((row) => row.required);
		if (!required.length || !(await this.available())) return;
		const stored = await this.db.accessRoleFieldPolicy.findUnique({
			where: { roleId },
			select: { rules: true },
		});
		if (!stored) return;
		const policy = rules.parse(stored.rules);
		for (const { fieldKey } of required)
			assertRoleCanCreateBuiltin(fieldKey, roleName, grants, policy);
	}
	async read(userId: string, roleId: string) {
		await requireWorkspaceAdmin(this.db, userId);
		const role = await this.db.accessRole.findUnique({ where: { id: roleId } });
		if (!role) throw new NotFoundException("角色不存在");
		const available = await this.available();
		const stored = available
			? await this.db.accessRoleFieldPolicy.findUnique({ where: { roleId } })
			: null;
		return {
			available,
			roleId,
			roleVersion: role.version,
			version: stored?.version ?? 0,
			fields: await this.catalog(),
			rules: stored ? rules.parse(stored.rules) : null,
		};
	}
	async save(userId: string, raw: z.infer<typeof saveFieldPolicyInput>) {
		const input = saveFieldPolicyInput.parse(raw);
		await requireWorkspaceAdmin(this.db, userId);
		if (!(await this.available()))
			throw new BadRequestException("字段权限迁移尚未应用");
		return this.db.$transaction(async (transaction) => {
			const tx = transaction as Db;
			await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('customer-builtin-field-policy'))`;
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await requireWorkspaceAdmin(tx, userId);
			const role = await tx.accessRole.findUnique({
				where: { id: input.roleId },
			});
			const before = await tx.accessRoleFieldPolicy.findUnique({
				where: { roleId: input.roleId },
			});
			if (!role) throw new NotFoundException("角色不存在");
			if (
				role.version !== input.roleVersion ||
				(before?.version ?? 0) !== input.version
			)
				throw new ConflictException("角色或字段权限已变化，请刷新重试");
			const fields = await new CustomerFieldAccessService(tx).catalog();
			const keys = new Set(fields.map((field) => field.key));
			for (const object of ["company", "customer_pool"] as const) {
				if (
					Object.keys(input.rules[object]).length !== keys.size ||
					Object.keys(input.rules[object]).some((key) => !keys.has(key))
				)
					throw new ConflictException("字段定义已变化，请刷新重试");
				for (const field of fields) {
					const actions = input.rules[object][field.key] ?? [];
					if (
						new Set(actions).size !== actions.length ||
						(field.locked &&
							["read", "create", "update"].some(
								(action) => !actions.includes(action as "read"),
							))
					)
						throw new BadRequestException("必需字段权限不能取消");
					if (
						(actions.includes("create") ||
							actions.includes("update") ||
							actions.includes("export")) &&
						!actions.includes("read")
					)
						throw new BadRequestException(
							"新建、编辑或导出字段必须同时允许查看",
						);
					if (
						field.required &&
						role.grants &&
						Array.isArray(role.grants) &&
						role.grants.some(
							(g) =>
								g &&
								typeof g === "object" &&
								!Array.isArray(g) &&
								(g.resource === object ||
									(object === "company" &&
										field.key.startsWith("contact.") &&
										g.resource === "contact")) &&
								g.action === "create",
						) &&
						!actions.includes("create")
					)
						throw new BadRequestException(
							"拥有新建权限的角色必须允许填写必填字段",
						);
				}
			}
			const after = await tx.accessRoleFieldPolicy.upsert({
				where: { roleId: input.roleId },
				create: { roleId: input.roleId, rules: input.rules },
				update: { rules: input.rules, version: { increment: 1 } },
			});
			await tx.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			const affected = await tx.accessMember.findMany({
				where: { roleIds: { has: input.roleId } },
				select: { userId: true },
			});
			await tx.agentTask.updateMany({
				where: {
					userId: { in: affected.map((row) => row.userId) },
					finishedAt: null,
				},
				data: {
					finishedAt: new Date(),
					outcome: "Cancelled: field permissions changed.",
				},
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "role.fields.save",
					targetId: input.roleId,
					before: before
						? { rules: before.rules, version: before.version }
						: undefined,
					after: { rules: after.rules, version: after.version },
				},
			});
			return { version: after.version };
		});
	}
	async assertExport(
		userId: string,
		ids: string[],
		columns: readonly string[] | undefined,
	) {
		const policy = await this.effective(userId);
		if (!policy) return;
		const rows = await this.db.company.findMany({
			where: { id: { in: ids } },
			select: { id: true, poolState: true },
		});
		for (const row of rows)
			for (const column of columns ?? [
				"name",
				"country",
				"industry",
				"website",
				"phone",
			]) {
				for (const key of fieldExportKeys(column)) {
					const object =
						row.poolState === "PUBLIC" ? "customer_pool" : "company";
					if (
						Object.hasOwn(policy[object], key) &&
						(!fieldAllowed(policy, object, key, "read") ||
							!fieldAllowed(policy, object, key, "export"))
					)
						throw new ForbiddenException("所选导出字段无权限，请重新选择");
				}
			}
	}
}

async function assertBuiltinCreateGrants(db: Db, key: string) {
	const roles = await db.accessRole.findMany({
		where: { fieldPolicy: { isNot: null } },
		select: {
			name: true,
			grants: true,
			fieldPolicy: { select: { rules: true } },
		},
	});
	for (const role of roles) {
		assertRoleCanCreateBuiltin(
			key,
			role.name,
			parseGrants(role.grants),
			rules.parse(role.fieldPolicy?.rules),
		);
	}
}

function assertRoleCanCreateBuiltin(
	key: string,
	name: string,
	grants: AccessGrant[],
	policy: FieldRules,
) {
	for (const object of ["company", "customer_pool"] as const) {
		const canCreate =
			grantScopes(grants, object, "create").length > 0 ||
			(key.startsWith("contact.") &&
				object === "company" &&
				grantScopes(grants, "contact", "create").length > 0);
		if (canCreate && !policy[object][key]?.includes("create"))
			throw new ConflictException(
				`角色「${name}」的字段权限不允许填写此必填字段`,
			);
	}
}
