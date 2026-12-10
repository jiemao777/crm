export type ActiveSupplierCreator = {
	code: string;
	name: string;
	email: string;
};
export type DepartedSupplierCreator = {
	code: string;
	name: string;
};
export type SupplierCreatorMapping =
	| (ActiveSupplierCreator & { kind: "active" })
	| (DepartedSupplierCreator & { kind: "departed" });

export const supplierCreatorMappings = [
	{ code: "001", name: "徐铭", email: "info@pangoogroup.com" },
	{ code: "009", name: "赵桂萍", email: "anna@pangoogroup.com" },
	{ code: "019", name: "李岩", email: "lucy@pangoogroup.com" },
	{ code: "021", name: "崔庆欣", email: "jack@pangoogroup.com" },
	{ code: "077", name: "刘斌", email: "bryan@pangoogroup.com" },
	{ code: "admin", name: "陈松", email: "peter@pangoogroup.com" },
] as const satisfies readonly ActiveSupplierCreator[];

export const departedSupplierCreatorMappings = [
	{ code: "002", name: "鲁红霞" },
	{ code: "003", name: "汪萌" },
	{ code: "004", name: "王彦" },
	{ code: "006", name: "韩林" },
	{ code: "011", name: "李重" },
	{ code: "012", name: "李娜" },
	{ code: "015", name: "及亚娟" },
	{ code: "016", name: "吕霖" },
	{ code: "020", name: "张鹏" },
	{ code: "025", name: "张腾月" },
	{ code: "033", name: "袁小龙" },
	{ code: "055", name: "吴艳君" },
	{ code: "061", name: "张彦雪" },
	{ code: "068", name: "廖志媛" },
	{ code: "072", name: "刘桂芳" },
] as const satisfies readonly DepartedSupplierCreator[];

const mappings = new Map<string, SupplierCreatorMapping>([
	...supplierCreatorMappings.map(
		(mapping) =>
			[mapping.code, { ...mapping, kind: "active" as const }] as const,
	),
	...departedSupplierCreatorMappings.map(
		(mapping) =>
			[mapping.code, { ...mapping, kind: "departed" as const }] as const,
	),
]);

export function supplierCreatorMapping(
	code: string | null | undefined,
): SupplierCreatorMapping | null {
	const normalized = code?.trim();
	if (!normalized) return null;
	return mappings.get(normalized) ?? null;
}

export const unmappedCreatorNotePrefix = "录入人（员工编码，未能映射）：";

const unmappedCreatorNoteLine = new RegExp(
	`^\\s*${unmappedCreatorNotePrefix}\\s*\\S+\\s*$`,
);
const unmappedCreatorNoteValue = new RegExp(
	`${unmappedCreatorNotePrefix}\\s*(\\S+)`,
);

function objectValue(value: unknown): Record<string, unknown> | null {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

export function legacyEmployeeCode(legacyData: unknown): string | null {
	const root = objectValue(legacyData);
	const refresh = objectValue(root?.fumengRefresh);
	const raw = objectValue(refresh?.raw);
	const value = raw?.KeyInID;
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function notesEmployeeCode(notes: string | null | undefined) {
	const match = notes?.match(unmappedCreatorNoteValue);
	return match?.[1]?.trim() || null;
}

export function supplierEmployeeCode(input: {
	legacyData: unknown;
	notes: string | null | undefined;
}): string | null {
	return legacyEmployeeCode(input.legacyData) ?? notesEmployeeCode(input.notes);
}

export function stripUnmappedCreatorNote(
	notes: string | null | undefined,
): string | null {
	if (!notes) return null;
	const lines = notes.split(/\r?\n/);
	const kept = lines.filter((line) => !unmappedCreatorNoteLine.test(line));
	if (kept.length === lines.length) return notes;
	const eol = notes.includes("\r\n") ? "\r\n" : "\n";
	const cleaned = kept.join(eol).replace(/\s+$/, "");
	return cleaned || null;
}

export function hasUnmappedCreatorNote(notes: string | null | undefined) {
	return Boolean(
		notes?.split(/\r?\n/).some((line) => unmappedCreatorNoteLine.test(line)),
	);
}
