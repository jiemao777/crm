export function customerGroupSubtreeIds(
	groups: { id: string; parentId: string | null }[],
	rootId: string,
) {
	if (!groups.some((group) => group.id === rootId)) return null;
	const children = new Map<string, string[]>();
	for (const group of groups) {
		if (!group.parentId) continue;
		const siblings = children.get(group.parentId) ?? [];
		siblings.push(group.id);
		children.set(group.parentId, siblings);
	}
	const ids = [rootId];
	const visited = new Set(ids);
	let frontier = ids;
	let depth = 0;
	while (frontier.length) {
		const next = frontier.flatMap((id) => children.get(id) ?? []);
		if (!next.length) return ids;
		depth += 1;
		if (depth > 2) return null;
		for (const id of next) {
			if (visited.has(id)) return null;
			visited.add(id);
			ids.push(id);
		}
		frontier = next;
	}
	return ids;
}

export function customerGroupParentError(
	groups: { id: string; parentId: string | null }[],
	id: string | undefined,
	parentId: string | null,
) {
	const parents = new Map(groups.map((group) => [group.id, group.parentId]));
	const ancestors = new Set<string>();
	let cursor = parentId;
	while (cursor) {
		if (cursor === id || ancestors.has(cursor)) return "CYCLE" as const;
		if (!parents.has(cursor)) return "MISSING_PARENT" as const;
		ancestors.add(cursor);
		cursor = parents.get(cursor) ?? null;
	}
	if (ancestors.size > 2) return "DEPTH" as const;
	if (!id) return;
	const children = new Map<string, string[]>();
	for (const group of groups) {
		if (!group.parentId) continue;
		children.set(group.parentId, [
			...(children.get(group.parentId) ?? []),
			group.id,
		]);
	}
	const visited = new Set<string>([id]);
	let frontier = [id];
	let depth = ancestors.size;
	while (frontier.length) {
		const next = frontier.flatMap((groupId) => children.get(groupId) ?? []);
		if (!next.length) return;
		depth += 1;
		if (depth > 2) return "SUBTREE_DEPTH" as const;
		for (const groupId of next) {
			if (visited.has(groupId)) return "CYCLE" as const;
			visited.add(groupId);
		}
		frontier = next;
	}
}
