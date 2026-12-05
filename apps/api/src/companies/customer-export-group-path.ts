type ExportGroup = {
	id: string;
	name: string;
	parentId: string | null;
	parent?: ExportGroup | null;
};

export function customerExportGroupPath(group: ExportGroup): string {
	const names: string[] = [];
	const visited = new Set<string>();
	let current: ExportGroup | undefined | null = group;
	while (current) {
		if (visited.has(current.id) || names.length === 3)
			throw new Error("客户分组层级无效，无法导出完整路径");
		visited.add(current.id);
		names.unshift(current.name);
		if (
			current.parentId &&
			(!current.parent || current.parent.id !== current.parentId)
		)
			throw new Error("客户分组上级缺失，无法导出完整路径");
		current = current.parentId ? current.parent : null;
	}
	return names.join(" / ");
}
