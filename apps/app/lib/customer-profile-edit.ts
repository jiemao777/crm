import type { RouterInputs } from "./trpc/types";

export const customerProfileFields = [
	{ key: "name", zh: "公司名称", en: "Company name", required: true },
	{ key: "shortName", zh: "公司简称", en: "Short name", maxLength: 200 },
	{
		key: "customerNumber",
		zh: "客户编号",
		en: "Customer number",
		maxLength: 100,
	},
	{ key: "domain", zh: "域名", en: "Domain" },
	{ key: "website", zh: "公司网址", en: "Website" },
	{ key: "industry", zh: "行业", en: "Industry" },
	{ key: "phone", zh: "座机", en: "Telephone" },
	{ key: "email", zh: "邮箱", en: "Email" },
	{ key: "fax", zh: "传真", en: "Fax", maxLength: 200 },
	{ key: "linkedinUrl", zh: "LinkedIn", en: "LinkedIn" },
	{ key: "description", zh: "公司简介", en: "Description" },
] as const;
export type CustomerProfileField =
	(typeof customerProfileFields)[number]["key"];
export type CustomerProfileValues = Record<CustomerProfileField, string>;
export type CustomerProfileSource = Record<CustomerProfileField, string | null>;

export const customerProfileTypeOptions = [
	"LEAD",
	"BUYER",
	"DISTRIBUTOR",
	"AGENT",
	"CUSTOMER",
] as const;
export type CustomerProfileType = (typeof customerProfileTypeOptions)[number];

export type CustomerProfileCompanySource = CustomerProfileSource & {
	customerType: CustomerProfileType;
	businessType: { id: string; name: string } | null;
	customerStage: { id: string; name: string; color: string } | null;
	leadSource: string | null;
	additionalLeadSources?: string[];
	country: string | null;
	city: string | null;
	owner: { id: string } | null;
};

export type CustomerProfileDraft = CustomerProfileValues & {
	customerType: CustomerProfileType;
	businessTypeId: string;
	customerStageId: string;
	leadSource: string;
	additionalLeadSources: string[];
	country: string;
	city: string;
	ownerId: string;
};

export function isCustomerProfileType(
	value: string,
): value is CustomerProfileType {
	return (customerProfileTypeOptions as readonly string[]).includes(value);
}

export function customerProfileValues(
	source: CustomerProfileSource,
): CustomerProfileValues {
	return Object.fromEntries(
		customerProfileFields.map(({ key }) => [key, source[key] ?? ""]),
	) as CustomerProfileValues;
}

export function customerProfileDraft(
	source: CustomerProfileCompanySource,
): CustomerProfileDraft {
	return {
		...customerProfileValues(source),
		customerType: source.customerType,
		businessTypeId: source.businessType?.id ?? "",
		customerStageId: source.customerStage?.id ?? "",
		leadSource: source.leadSource ?? "",
		additionalLeadSources: source.additionalLeadSources ?? [],
		country: source.country ?? "",
		city: source.city ?? "",
		ownerId: source.owner?.id ?? "",
	};
}

function textPatch(
	initial: CustomerProfileValues,
	draft: CustomerProfileValues,
): RouterInputs["companies"]["update"]["data"] {
	const patch: RouterInputs["companies"]["update"]["data"] = {};
	for (const { key } of customerProfileFields) {
		if (draft[key] === initial[key]) continue;
		const value = draft[key].trim();
		switch (key) {
			case "shortName":
			case "customerNumber":
			case "fax":
				patch[key] = value || null;
				break;
			default:
				patch[key] = value;
		}
	}
	return patch;
}

export function customerProfilePatch(
	initial: CustomerProfileValues,
	draft: CustomerProfileValues,
): RouterInputs["companies"]["update"]["data"] {
	if (!draft.name.trim()) throw new Error("NAME_REQUIRED");
	return textPatch(initial, draft);
}

export function customerProfileUpdate(
	initial: CustomerProfileDraft,
	draft: CustomerProfileDraft,
	options: { canAssignOwner: boolean },
): RouterInputs["companies"]["update"]["data"] {
	if (!draft.name.trim()) throw new Error("NAME_REQUIRED");
	const patch = textPatch(initial, draft);
	if (draft.customerType !== initial.customerType)
		patch.customerType = draft.customerType;
	const businessTypeId = draft.businessTypeId.trim();
	if (businessTypeId !== initial.businessTypeId)
		patch.businessTypeId = businessTypeId || null;
	const customerStageId = draft.customerStageId.trim();
	if (customerStageId !== initial.customerStageId)
		patch.customerStageId = customerStageId || null;
	const leadSource = draft.leadSource.trim();
	if (leadSource !== initial.leadSource) patch.leadSource = leadSource || null;
	if (
		JSON.stringify(draft.additionalLeadSources) !==
		JSON.stringify(initial.additionalLeadSources)
	)
		patch.additionalLeadSources = draft.additionalLeadSources;
	const country = draft.country.trim();
	if (country !== initial.country.trim()) patch.country = country;
	const city = draft.city.trim();
	if (city !== initial.city.trim()) patch.city = city;
	if (options.canAssignOwner) {
		const ownerId = draft.ownerId.trim();
		if (ownerId !== initial.ownerId) patch.ownerId = ownerId || null;
	}
	return patch;
}

export function customerProfileIsDirty(
	initial: CustomerProfileDraft,
	draft: CustomerProfileDraft,
	options: { canAssignOwner: boolean },
): boolean {
	try {
		return (
			Object.keys(customerProfileUpdate(initial, draft, options)).length > 0
		);
	} catch {
		return true;
	}
}

export type CustomerProfileCustomValues = Record<string, string>;

export type CustomerProfileCustomField = {
	id: string;
	name: string;
	type: "TEXT" | "NUMBER" | "DATE";
	required: boolean;
};

export function customerProfileCustomValues(
	values: Record<string, string | number | null> | undefined,
	fields: readonly CustomerProfileCustomField[],
): CustomerProfileCustomValues {
	const draft: CustomerProfileCustomValues = {};
	for (const field of fields) {
		const value = values?.[field.id];
		draft[field.id] =
			value === null || value === undefined ? "" : String(value);
	}
	return draft;
}

export function customerProfileCustomPatch(
	initial: CustomerProfileCustomValues,
	draft: CustomerProfileCustomValues,
	fields: readonly CustomerProfileCustomField[],
): NonNullable<RouterInputs["companies"]["update"]["data"]["customFields"]> {
	const patch: NonNullable<
		RouterInputs["companies"]["update"]["data"]["customFields"]
	> = {};
	for (const field of fields) {
		const value = draft[field.id] ?? "";
		if (value === (initial[field.id] ?? "")) continue;
		if (value.trim() === "") {
			if (field.required) throw new Error(`REQUIRED:${field.name}`);
			patch[field.id] = null;
			continue;
		}
		if (field.type === "NUMBER") {
			const parsed = Number(value);
			if (!Number.isFinite(parsed)) throw new Error(`NUMBER:${field.name}`);
			patch[field.id] = parsed;
			continue;
		}
		patch[field.id] = value.trim();
	}
	return patch;
}
