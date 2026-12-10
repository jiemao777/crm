export type SupplierCreatorView =
	| {
			kind: "user";
			name: string;
			email: string;
			departed: false;
	  }
	| {
			kind: "legacy";
			name: string;
			email: null;
			departed: true;
	  }
	| null;

type SupplierCreatorSource = {
	createdBy: { name: string; email: string } | null;
	createdByName: string | null;
	legacyCreatorName: string | null;
};

export function presentSupplierCreator(
	source: SupplierCreatorSource,
): SupplierCreatorView {
	if (source.createdBy)
		return {
			kind: "user",
			name: source.createdByName ?? source.createdBy.name,
			email: source.createdBy.email,
			departed: false,
		};
	if (source.legacyCreatorName)
		return {
			kind: "legacy",
			name: source.legacyCreatorName,
			email: null,
			departed: true,
		};
	return null;
}

export function supplierCreatorLabel(creator: SupplierCreatorView) {
	if (!creator) return "";
	if (creator.departed) return `${creator.name}（已离职）`;
	return creator.email ? `${creator.name} <${creator.email}>` : creator.name;
}

export function supplierCreateData<T extends object>(userId: string, data: T) {
	return { ...data, createdById: userId };
}
