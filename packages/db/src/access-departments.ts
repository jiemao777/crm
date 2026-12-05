import type { Db } from "./client";

export async function departmentOwnerIds(
	database: Db,
	rootIds: readonly string[],
	includeDescendants: boolean,
): Promise<string[]> {
	if (!rootIds.length) return [];
	const nodes = await database.accessTeam.findMany({
		select: { id: true, parentId: true },
	});
	if (nodes.length > 1000) throw new Error("Department tree exceeds limit.");
	const parents = new Map(nodes.map((node) => [node.id, node.parentId]));
	if (parents.size !== nodes.length || rootIds.some((id) => !parents.has(id)))
		throw new Error("Invalid department roots.");
	for (const node of nodes) {
		const seen = new Set<string>();
		let current: string | null = node.id;
		while (current !== null) {
			if (!parents.has(current) || seen.has(current) || seen.size >= 8)
				throw new Error("Invalid department hierarchy.");
			seen.add(current);
			current = parents.get(current) ?? null;
		}
	}
	const selected = new Set(rootIds);
	if (includeDescendants) {
		const pending = [...selected];
		while (pending.length) {
			const parent = pending.pop();
			for (const node of nodes) {
				if (node.parentId !== parent || selected.has(node.id)) continue;
				selected.add(node.id);
				pending.push(node.id);
			}
		}
	}
	const members = await database.accessMember.findMany({
		where: { teamIds: { hasSome: [...selected] } },
		select: { userId: true },
	});
	return [...new Set(members.map((member) => member.userId))].sort();
}

export async function managedDepartmentScope(
	database: Db,
	actorId: string,
	rootIds: readonly string[],
): Promise<{ owners: string[]; excludedPeers: string[] }> {
	const roots = [...new Set(rootIds)];
	if (!roots.length) return { owners: [], excludedPeers: [] };
	const members = await database.accessMember.findMany({
		where: { managedTeamIds: { hasSome: roots } },
		select: { userId: true, managedTeamIds: true },
	});
	const excluded = new Map(
		members.map((member) => [member.userId, new Set(member.managedTeamIds)]),
	);
	const allowed = new Set<string>();
	const candidates = new Set<string>();
	for (const root of roots) {
		for (const userId of await departmentOwnerIds(database, [root], true)) {
			candidates.add(userId);
			if (userId === actorId || !excluded.get(userId)?.has(root))
				allowed.add(userId);
		}
	}
	return {
		owners: [...allowed].sort(),
		excludedPeers: [...candidates].filter((id) => !allowed.has(id)).sort(),
	};
}

export async function managedDepartmentOwnerIds(
	database: Db,
	actorId: string,
	rootIds: readonly string[],
): Promise<string[]> {
	return (await managedDepartmentScope(database, actorId, rootIds)).owners;
}
