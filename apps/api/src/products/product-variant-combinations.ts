export type ProductSpecificationAxis = {
	specificationId: string;
	valueIds: string[];
};

export function productVariantCombinations(axes: ProductSpecificationAxis[]) {
	if (axes.length === 0) return [];
	const specifications = new Set<string>();
	let count = 1;
	for (const axis of axes) {
		if (
			!axis.specificationId.trim() ||
			specifications.has(axis.specificationId)
		)
			throw new Error("Duplicate or empty specification");
		specifications.add(axis.specificationId);
		if (
			axis.valueIds.length === 0 ||
			axis.valueIds.some((id) => !id.trim()) ||
			new Set(axis.valueIds).size !== axis.valueIds.length
		)
			throw new Error("Empty or duplicate specification value");
		count *= axis.valueIds.length;
		if (count > 1000) throw new Error("Product SKU count exceeds 1000");
	}
	let combinations: { specificationId: string; valueId: string }[][] = [[]];
	for (const axis of axes) {
		combinations = combinations.flatMap((combination) =>
			axis.valueIds.map((valueId) => [
				...combination,
				{ specificationId: axis.specificationId, valueId },
			]),
		);
	}
	return combinations;
}
