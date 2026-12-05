import type { AccessAction, AccessGrant } from "@crm/db/access-policy";

export const MAIL_ROLE_PRESETS = [
	{
		id: "access-mail-reader",
		name: "邮件只读",
		description: "阅读本人及获明确授权的邮件，不提供发送、删除或附件下载动作。",
		actions: ["read"] as AccessAction[],
	},
	{
		id: "access-mail-writer",
		name: "邮件写信",
		description: "阅读、创建及编辑草稿、发送邮件；原附件下载仍需单独动作权限。",
		actions: ["read", "create", "update", "send"] as AccessAction[],
	},
	{
		id: "access-mail-operator",
		name: "邮件处理",
		description:
			"阅读、写信、发送、删除、附件下载和归档客户；不自动授予邮箱共享。",
		actions: [
			"read",
			"create",
			"update",
			"delete",
			"send",
			"download",
			"intake",
		] as AccessAction[],
	},
].map((preset) => ({
	...preset,
	grants: preset.actions.map(
		(action) =>
			({ resource: "mail", action, scope: "own" }) satisfies AccessGrant,
	),
}));

export type DepartmentNode = {
	id: string;
	parentId: string | null;
	name: string;
};
export function validateDepartmentTree(nodes: DepartmentNode[]) {
	if (nodes.length > 1000)
		throw new Error("A maximum of 1000 departments is supported.");
	const byId = new Map(nodes.map((node) => [node.id, node]));
	if (byId.size !== nodes.length)
		throw new Error("Department ids must be unique.");
	const depths = new Map<string, number>();
	function depth(id: string, path: Set<string>): number {
		const existing = depths.get(id);
		if (existing !== undefined) return existing;
		if (path.has(id))
			throw new Error("Department hierarchy cannot contain a cycle.");
		const node = byId.get(id);
		if (!node) throw new Error("Parent department not found.");
		path.add(id);
		const result = node.parentId ? depth(node.parentId, path) + 1 : 0;
		path.delete(id);
		if (result >= 8)
			throw new Error("A maximum of eight department levels is supported.");
		depths.set(id, result);
		return result;
	}
	for (const node of nodes) depth(node.id, new Set());
	return depths;
}
export function departmentScopeIds(
	nodes: DepartmentNode[],
	rootIds: readonly string[],
	includeDescendants: boolean,
): string[] {
	validateDepartmentTree(nodes);
	const existing = new Set(nodes.map((node) => node.id));
	if (rootIds.some((id) => !existing.has(id)))
		throw new Error("Scope department not found.");
	const selected = new Set(rootIds);
	if (includeDescendants) {
		const children = new Map<string, string[]>();
		for (const node of nodes) {
			if (!node.parentId) continue;
			const entries = children.get(node.parentId) ?? [];
			entries.push(node.id);
			children.set(node.parentId, entries);
		}
		const pending = [...selected];
		while (pending.length) {
			const parent = pending.pop();
			if (!parent) continue;
			for (const child of children.get(parent) ?? []) {
				if (selected.has(child)) continue;
				selected.add(child);
				pending.push(child);
			}
		}
	}
	return [...selected].sort();
}

export function sameMailGrants(left: unknown, right: AccessGrant[]) {
	if (!Array.isArray(left)) return false;
	const canonical = (values: unknown[]) =>
		values
			.map((value) => {
				if (
					!value ||
					typeof value !== "object" ||
					!("resource" in value) ||
					!("action" in value) ||
					!("scope" in value)
				)
					return "invalid";
				return `${value.resource}:${value.action}:${value.scope}`;
			})
			.sort();
	return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}
