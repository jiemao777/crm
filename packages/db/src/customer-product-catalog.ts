export type CustomerProductCategory = {
	value: string;
	label: string;
	parentId: string | null;
	leaf: boolean;
	sourcePathKey: string;
};

export type CustomerProductSelection = {
	value: string;
	label: string;
	path: string[];
};

export type CustomerProductCatalogSnapshot = {
	source: string;
	surface: string;
	captureVersion: number;
	completeExpansion: boolean;
	observedAt: string;
	sourceSha256: string;
	rootCount: number;
	nodeCount: number;
	leafCount: number;
	nodes: readonly CustomerProductCategory[];
};

export function validateCustomerProductCatalogSnapshot(
	snapshot: CustomerProductCatalogSnapshot,
) {
	if (
		snapshot.source !== "https://crm.xiaoman.cn/crm/customer/list" ||
		snapshot.surface !== "unsubmitted-customer-create-draft" ||
		snapshot.captureVersion !== 2 ||
		snapshot.completeExpansion !== true ||
		!Number.isFinite(Date.parse(snapshot.observedAt)) ||
		!/^[a-f0-9]{64}$/.test(snapshot.sourceSha256) ||
		snapshot.rootCount !== 55 ||
		snapshot.rootCount !==
			snapshot.nodes.filter((node) => node.parentId === null).length ||
		snapshot.nodeCount !== snapshot.nodes.length ||
		snapshot.leafCount !== snapshot.nodes.filter((node) => node.leaf).length
	)
		throw new Error(
			"Incomplete or inconsistent customer product catalog snapshot",
		);
	validateCustomerProductCategories(snapshot.nodes);
}

export function customerProductCategoryValue(sourcePathKey: string) {
	if (!/^\d+(?:__RC_CASCADER_SPLIT__\d+){0,11}$/.test(sourcePathKey))
		throw new Error("Invalid customer product source path");
	return sourcePathKey.split("__RC_CASCADER_SPLIT__").join("/");
}

export function validateCustomerProductCategories(
	nodes: readonly CustomerProductCategory[],
) {
	const byId = new Map<string, CustomerProductCategory>();
	const childCounts = new Map<string, number>();
	for (const node of nodes) {
		if (
			node.value !== customerProductCategoryValue(node.sourcePathKey) ||
			byId.has(node.value) ||
			!node.label.trim() ||
			Array.from(node.label).some((character) => {
				const code = character.charCodeAt(0);
				return code < 32 || code === 127;
			})
		)
			throw new Error("Invalid or duplicate customer product category");
		const segments = node.value.split("/");
		const parent = segments.length > 1 ? segments.slice(0, -1).join("/") : null;
		if (node.parentId !== parent)
			throw new Error("Customer product parent differs from its source path");
		byId.set(node.value, node);
		if (node.parentId)
			childCounts.set(node.parentId, (childCounts.get(node.parentId) ?? 0) + 1);
	}
	for (const node of nodes) {
		if (node.parentId && !byId.has(node.parentId))
			throw new Error("Customer product category has a missing parent");
		if (node.leaf === childCounts.has(node.value))
			throw new Error(
				"Customer product leaf differs from the observed hierarchy",
			);
	}
}

export function resolveCustomerProductSelection(
	nodes: readonly CustomerProductCategory[],
	values: readonly string[],
) {
	return createCustomerProductCatalog(nodes).resolveSelection(values);
}

export function createCustomerProductCatalog(
	nodes: readonly CustomerProductCategory[],
) {
	validateCustomerProductCategories(nodes);
	const byId = new Map(nodes.map((node) => [node.value, node]));
	const selections = new Map<string, CustomerProductSelection>();
	const valuesByPath = new Map<string, string[]>();
	for (const node of nodes) {
		const path: CustomerProductCategory[] = [node];
		let parentId = node.parentId;
		while (parentId) {
			const parent = byId.get(parentId);
			if (!parent)
				throw new Error("Customer product selection has a missing parent");
			path.unshift(parent);
			parentId = parent.parentId;
		}
		const labels = path.map((item) => item.label);
		selections.set(node.value, {
			value: node.value,
			label: node.label,
			path: labels,
		});
		const pathKey = JSON.stringify(labels);
		const values = valuesByPath.get(pathKey) ?? [];
		values.push(node.value);
		valuesByPath.set(pathKey, values);
	}
	const resolveSelection = (values: readonly string[]) => {
		const seen = new Set<string>();
		return values.map((value) => {
			const selection = selections.get(value);
			if (!selection || seen.has(value))
				throw new Error("Unknown or duplicate customer product selection");
			seen.add(value);
			return { ...selection, path: [...selection.path] };
		});
	};
	const children = new Map<string, string[]>();
	for (const node of nodes) {
		if (!node.parentId) continue;
		const siblings = children.get(node.parentId) ?? [];
		siblings.push(node.value);
		children.set(node.parentId, siblings);
	}
	const bottomUp = [...nodes].sort(
		(a, b) => b.value.split("/").length - a.value.split("/").length,
	);
	const descendants = (value: string): string[] => [
		value,
		...(children.get(value) ?? []).flatMap(descendants),
	];
	const selectionState = (values: readonly string[]) => {
		resolveSelection(values);
		const selected = new Set(values.flatMap(descendants));
		const checked = new Map<string, boolean | "indeterminate">();
		for (const node of bottomUp) {
			const siblings = children.get(node.value);
			if (siblings) {
				if (siblings.every((value) => selected.has(value)))
					selected.add(node.value);
				else selected.delete(node.value);
			}
			checked.set(
				node.value,
				selected.has(node.value)
					? true
					: siblings?.some((value) => checked.get(value))
						? "indeterminate"
						: false,
			);
		}
		return {
			checkedValues: [...selected],
			values: [...selected].filter((value) => {
				const parentId = byId.get(value)?.parentId;
				return !parentId || !selected.has(parentId);
			}),
			checked,
		};
	};
	return {
		resolveSelection,
		selectionState,
		changeSelection(
			values: readonly string[],
			value: string,
			selected: boolean,
		) {
			resolveSelection([value]);
			const state = selectionState(values);
			const checked = new Set(state.checkedValues);
			for (const descendant of descendants(value)) {
				if (selected) checked.add(descendant);
				else checked.delete(descendant);
			}
			if (!selected) {
				let parent = byId.get(value)?.parentId;
				while (parent) {
					checked.delete(parent);
					parent = byId.get(parent)?.parentId;
				}
			}
			return selectionState([...checked]);
		},
		searchLeaves(query: string) {
			if (!query) return [];
			const values: string[] = [];
			for (const node of nodes) {
				if (!node.leaf) continue;
				const selection = selections.get(node.value);
				if (selection?.path.some((label) => label.includes(query)))
					values.push(node.value);
				if (values.length === 50) break;
			}
			return resolveSelection(values);
		},
		resolvePaths(paths: readonly (readonly string[])[]) {
			return resolveSelection(
				paths.map((path) => {
					const values = valuesByPath.get(JSON.stringify(path));
					if (values?.length !== 1 || !values[0])
						throw new Error("Unknown or ambiguous customer product path");
					return values[0];
				}),
			);
		},
	};
}
