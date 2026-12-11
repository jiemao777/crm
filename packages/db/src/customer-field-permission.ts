import type { Db } from "./client";
import {
	type FieldAction,
	type FieldRules,
	fieldAllowed,
	fieldKey,
} from "./customer-field-access";
import { WORKSPACE_ID } from "./workspace";

export async function companyFieldsAllowed<T extends string>(
	db: Pick<
		Db,
		| "member"
		| "accessPolicy"
		| "accessMember"
		| "accessRole"
		| "accessRoleFieldPolicy"
		| "customerBuiltinFieldPolicy"
	>,
	userId: string,
	fields: readonly T[],
	actions: readonly FieldAction[],
): Promise<Set<T>> {
	const hidden = new Set(
		(
			await db.customerBuiltinFieldPolicy.findMany({
				where: { visible: false },
				select: { fieldKey: true },
			})
		).map((row) => row.fieldKey),
	);
	const visible = fields.filter(
		(field) => !hidden.has(fieldKey("Company", field)),
	);
	const member = await db.member.findUnique({
		where: { organizationId_userId: { organizationId: WORKSPACE_ID, userId } },
		select: { role: true },
	});
	if (!member) return new Set();
	const policy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true },
	});
	if (["owner", "admin"].includes(member.role) || !policy?.enabled)
		return new Set(visible);
	const access = await db.accessMember.findUnique({
		where: { userId },
		select: { roleIds: true },
	});
	const roles = await db.accessRole.findMany({
		where: { id: { in: access?.roleIds ?? [] } },
		select: { id: true },
	});
	const policies = await db.accessRoleFieldPolicy.findMany({
		where: { roleId: { in: roles.map((role) => role.id) } },
		select: { roleId: true, rules: true },
	});
	const rules = new Map(
		policies.map((row) => [row.roleId, row.rules as unknown as FieldRules]),
	);
	return new Set(
		visible.filter((field) =>
			actions.every((action) =>
				roles.some((role) => {
					const own = rules.get(role.id);
					return (
						!own ||
						fieldAllowed(own, "company", fieldKey("Company", field), action)
					);
				}),
			),
		),
	);
}
