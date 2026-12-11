import type { AccessGrant } from "../src/access-policy";
import {
	FIELD_ACTIONS,
	type FieldRules,
	fieldAllowed,
	mergeFieldRoles,
} from "../src/customer-field-access";
import {
	expected,
	hideNames,
	obsoleteNames,
	reviewNames,
} from "./role-cleanup-baseline";

export class CleanupConflict extends Error {}
export type CleanupRole = {
	id: string;
	name: string;
	hidden: boolean;
	grants: AccessGrant[];
	fields: FieldRules | null;
};
export type CleanupMember = {
	userId: string;
	name: string;
	disabled: boolean;
	systemRole: string;
	roleIds: string[];
};
export type RoleUse = Record<string, string[]>;
export const mergedName = "档案审核";
export const removedNames = [...reviewNames, "销售人员", ...obsoleteNames];

function grantKey(grant: AccessGrant) {
	return `${grant.resource}:${grant.action}:${grant.scope}`;
}

function grantKeys(grants: AccessGrant[]) {
	return [...new Set(grants.map(grantKey))].sort();
}

function difference(before: string[], after: string[]) {
	return {
		removed: before.filter((key) => !after.includes(key)),
		added: after.filter((key) => !before.includes(key)),
	};
}

type FieldCatalog = { keys: string[]; hidden: string[]; enabled: boolean };

function fieldDifferences(
	catalog: FieldCatalog,
	from: (FieldRules | null)[],
	to: (FieldRules | null)[],
) {
	const effective = (rules: (FieldRules | null)[]) => {
		const policy = mergeFieldRoles(catalog.keys, rules);
		return [policy.company, policy.customer_pool].every((object) =>
			Object.values(object).every(
				(actions) => actions.length === FIELD_ACTIONS.length,
			),
		)
			? undefined
			: policy;
	};
	const left = effective(from);
	const right = effective(to);
	const keys = [
		...catalog.keys,
		...catalog.keys
			.filter((key) => key.startsWith("custom_"))
			.map((key) => `contact.${key}`),
	];
	return (["company", "customer_pool"] as const).flatMap((object) =>
		keys
			.filter((key) => !catalog.hidden.includes(key))
			.flatMap((key) => {
				const actions = (policy: FieldRules | undefined) =>
					FIELD_ACTIONS.filter((action) =>
						fieldAllowed(policy, object, key, action),
					);
				const diff = difference(actions(left), actions(right));
				return diff.added.length || diff.removed.length
					? [{ object, key, ...diff }]
					: [];
			}),
	);
}

export function planCleanup(
	roles: CleanupRole[],
	members: CleanupMember[],
	uses: RoleUse,
	completed: boolean,
	catalog: FieldCatalog,
) {
	const errors: string[] = [];
	const skipped: string[] = [];
	const byName = new Map<string, CleanupRole>();
	const baselines = new Map(Object.entries(expected));
	const union = new Map<string, AccessGrant>();
	for (const name of reviewNames) {
		for (const grant of expected[name]!) union.set(grantKey(grant), grant);
	}
	const mergedGrants = [...union.values()];
	baselines.set(mergedName, mergedGrants);
	for (const role of roles) {
		const name = role.name.trim();
		if (!baselines.has(name)) continue;
		if (byName.has(name) || name !== role.name)
			throw new CleanupConflict(`角色名称有歧义：${name}`);
		byName.set(name, role);
	}
	const find = (name: string) => {
		const role = byName.get(name);
		if (!role) throw new CleanupConflict(`缺少角色：${name}`);
		return role;
	};
	for (const [name, grants] of baselines) {
		const shouldExist =
			name === mergedName
				? completed
				: !(completed && removedNames.includes(name));
		if (!shouldExist) {
			if (byName.has(name))
				throw new CleanupConflict(`角色状态与整理记录不符：${name}`);
			continue;
		}
		const role = find(name);
		const diff = difference(grantKeys(grants), grantKeys(role.grants));
		if (diff.added.length || diff.removed.length)
			errors.push(
				`${name} 权限不符：缺少 ${diff.removed.join(", ")}；多出 ${diff.added.join(", ")}`,
			);
		if (role.id === "access-legacy")
			errors.push(`系统兼容角色不能参与整理：${name}`);
	}
	const ordinary = find("普通用户");
	const sales = byName.get("销售人员");
	const fieldDiff = sales
		? fieldDifferences(
				{ ...catalog, hidden: [] },
				[sales.fields],
				[ordinary.fields],
			)
		: [];
	const reviewRoles = completed ? [] : reviewNames.map(find);
	const reviewFields = reviewRoles.map((role) => role.fields);
	const mergedFields = reviewFields.includes(null)
		? null
		: mergeFieldRoles(catalog.keys, reviewFields);
	const merged: CleanupRole = completed
		? find(mergedName)
		: {
				id: "access-archive-review",
				name: mergedName,
				hidden: false,
				grants: mergedGrants,
				fields: mergedFields,
			};
	if (!completed && roles.some((role) => role.id === merged.id))
		errors.push("档案审核角色标识已被占用");
	if (!completed && ordinary.hidden) errors.push("普通用户已隐藏，不能新分配");
	const retiring = completed ? [] : removedNames.map((name) => find(name));
	const reviewIds = reviewRoles.map((role) => role.id);
	const retiredIds = retiring.map((role) => role.id);
	for (const role of retiring) {
		const refs = uses[role.id] ?? [];
		if (refs.length) errors.push(`${role.name} 仍用于：${refs.join("、")}`);
	}
	const byId = new Map([...roles, merged].map((role) => [role.id, role]));
	const effective = (ids: string[]) =>
		grantKeys(
			ids.flatMap((id) => {
				const role = byId.get(id);
				if (!role) throw new CleanupConflict(`成员引用了不存在的角色：${id}`);
				return role.grants;
			}),
		);
	const assignments = members.map((member) => {
		const before = member.roleIds;
		const compareFields = (from: string[], to: string[]) => {
			if (
				from === to ||
				!catalog.enabled ||
				["owner", "admin"].includes(member.systemRole)
			)
				return [];
			const policies = (ids: string[]) =>
				ids.map((id) => byId.get(id)?.fields ?? null);
			return fieldDifferences(catalog, policies(from), policies(to));
		};
		let after = before;
		if (before.some((id) => reviewIds.includes(id))) {
			after = [
				...new Set(
					before.map((id) => (reviewIds.includes(id) ? merged.id : id)),
				),
			];
			const diff = difference(effective(before), effective(after));
			if (diff.added.length || diff.removed.length)
				errors.push(
					`合并会改变 ${member.name}（${member.userId}）的档案审核权限：${JSON.stringify(diff)}`,
				);
		}
		const reviewFieldDifferences = compareFields(before, after);
		if (reviewFieldDifferences.length)
			errors.push(
				`合并会改变 ${member.name}（${member.userId}）的审核角色有效字段权限`,
			);
		const afterReview = after;
		if (sales && after.includes(sales.id))
			after = [
				...new Set(after.map((id) => (id === sales.id ? ordinary.id : id))),
			];
		for (const id of after.filter((id) => retiredIds.includes(id)))
			errors.push(
				`${byId.get(id)?.name} 仍有成员：${member.name}（${member.userId}）`,
			);
		return {
			...member,
			reviewFieldDifferences,
			salesFieldDifferences: compareFields(afterReview, after),
			before,
			after,
			grants: difference(effective(before), effective(after)),
		};
	});
	const hide = hideNames.flatMap((name) => {
		const role = find(name);
		const assigned = assignments
			.filter((row) => row.after.includes(role.id))
			.map((row) => row.name);
		const refs = [...assigned, ...(uses[role.id] ?? [])];
		if (refs.length) {
			skipped.push(`${role.name} 仍在使用：${refs.join("、")}`);
			return [];
		}
		return role.hidden ? [] : [role];
	});
	const roleChanges = roles.map((role) => ({
		before: role,
		after: retiredIds.includes(role.id)
			? null
			: hide.includes(role)
				? { ...role, hidden: true }
				: role,
	}));
	return {
		errors,
		skipped,
		fieldDiff,
		assignments,
		roles: [
			...roleChanges,
			...(completed ? [] : [{ before: null, after: merged }]),
		],
		create: completed ? null : merged,
		hide,
		retiring,
	};
}
