export const FIELD_ACTIONS = ["read", "create", "update", "export"] as const;
export type FieldAction = (typeof FIELD_ACTIONS)[number];
export type FieldObject = "company" | "customer_pool";
export type FieldRules = Record<FieldObject, Record<string, FieldAction[]>>;
export type EffectiveFields = Record<
	FieldObject,
	Record<string, FieldAction[]>
> & { workspaceHidden?: string[] };
export const COMPANY_FIELD_CATALOG = [
	["name", "公司名称", "Name"],
	["ownerName", "负责人", "Owner"],
	["createdAt", "创建时间", "Created at"],
	["updatedAt", "更新时间", "Updated at"],
	["customerGroups", "客户分组", "Customer groups"],
	["customerTags", "客户标签", "Customer tags"],
	["shortName", "简称", "Short name"],
	["customerNumber", "客户编号", "Customer number"],
	["country", "国家地区", "Country"],
	["city", "城市", "City"],
	["address", "详细地址", "Address"],
	["website", "公司网址", "Website"],
	["phone", "电话", "Phone"],
	["fax", "传真", "Fax"],
	["email", "邮箱", "Email"],
	["linkedinUrl", "LinkedIn", "LinkedIn"],
	["twitterUrl", "Twitter", "Twitter"],
	["githubUrl", "GitHub", "GitHub"],
	["pricingUrl", "价格页面", "Pricing page"],
	["careersUrl", "招聘页面", "Careers page"],
	["subIndustry", "子行业", "Sub-industry"],
	["industry", "行业", "Industry"],
	["description", "备注", "Description"],
	["leadSource", "客户来源", "Customer source"],
	["productInterest", "采购产品", "Product interest"],
	["mainProductCategoryIds", "主营产品", "Main products"],
	["purchaseIntent", "采购意向", "Purchase intent"],
	["annualPurchaseBand", "年采购额", "Annual purchases"],
	["customerLevel", "客户等级", "Customer level"],
	["customerStarRating", "客户星级", "Customer stars"],
	["customerType", "客户类型", "Customer type"],
	["businessTypeId", "业务类型", "Business type"],
	["customerStageId", "客户阶段", "Customer stage"],
	["language", "语言", "Language"],
	["timezone", "时区", "Timezone"],
	["targetMarkets", "目标市场", "Target markets"],
	["contact.lastName", "联系人姓氏", "Contact last name"],
	["contact.nickname", "联系人昵称", "Contact nickname"],
	["contact.email", "联系人邮箱", "Contact email"],
	["contact.phone", "联系人电话", "Contact phone"],
	["contact.title", "联系人职位", "Contact title"],
	["contact.seniority", "联系人职级", "Contact seniority"],
	["contact.birthday", "联系人生日", "Contact birthday"],
	["contact.gender", "联系人性别", "Contact gender"],
	["contact.notes", "联系人备注", "Contact notes"],
	["contact.linkedinUrl", "联系人 LinkedIn", "Contact LinkedIn"],
	["contact.twitterUrl", "联系人 Twitter", "Contact Twitter"],
	["contact.facebookUrl", "联系人 Facebook", "Contact Facebook"],
	["contact.githubUrl", "联系人 GitHub", "Contact GitHub"],
	["contact.imageUrl", "联系人头像", "Contact image"],
] as const;
export const FIELD_ALIASES: Record<string, string> = {
	owner: "ownerName",
	domain: "website",
	countryCode: "country",
	stateCode: "address",
	sourceDetailId: "leadSource",
	sourceDetail: "leadSource",
	additionalLeadSources: "leadSource",
	businessType: "businessTypeId",
	customerStage: "customerStageId",
};
export const LOCKED_FIELDS = new Set([
	"name",
	"ownerName",
	"createdAt",
	"updatedAt",
]);

export const REQUIRED_BUILTIN_FIELDS: ReadonlySet<string> = new Set([
	"shortName",
	"customerNumber",
	"country",
	"city",
	"address",
	"website",
	"phone",
	"fax",
	"industry",
	"leadSource",
	"businessTypeId",
	"customerStageId",
	"customerType",
	"customerStarRating",
	"customerLevel",
	"productInterest",
	"mainProductCategoryIds",
	"purchaseIntent",
	"annualPurchaseBand",
	"contact.lastName",
	"contact.nickname",
	"contact.email",
	"contact.phone",
	"contact.title",
	"contact.linkedinUrl",
	"contact.facebookUrl",
	"contact.twitterUrl",
]);

export const FIXED_BUILTIN_FIELDS: ReadonlySet<string> = new Set([
	...LOCKED_FIELDS,
	"customerGroups",
	"customerTags",
]);

export function customerBuiltinRequiredError(error: unknown) {
	if (!(error instanceof Error)) return null;
	const key = error.message.match(/CRM_REQUIRED_FIELD:([A-Za-z.]+)/)?.[1];
	if (!key || !REQUIRED_BUILTIN_FIELDS.has(key)) return null;
	return COMPANY_FIELD_CATALOG.find(([field]) => field === key) ?? null;
}

export function customerBuiltinValuePresent(value: unknown) {
	if (typeof value === "string") return !!value.trim();
	if (Array.isArray(value)) return value.length > 0;
	return value !== null && value !== undefined;
}
export function fieldKey(model: string, field: string) {
	return model === "Contact"
		? `contact.${field}`
		: (FIELD_ALIASES[field] ?? field);
}
export function fieldAllowed(
	policy: EffectiveFields | undefined,
	object: FieldObject,
	key: string,
	action: FieldAction,
) {
	if (!policy || (LOCKED_FIELDS.has(key) && action !== "export")) return true;
	return policy[object][key]?.includes(action) ?? false;
}
export function mergeFieldRoles(
	keys: string[],
	policies: (FieldRules | null)[],
): EffectiveFields {
	const forObject = (object: FieldObject) =>
		Object.fromEntries(
			keys.map((key) => [
				key,
				FIELD_ACTIONS.filter((action) =>
					policies.some(
						(rules) => !rules || fieldAllowed(rules, object, key, action),
					),
				),
			]),
		);
	return {
		company: forObject("company"),
		customer_pool: forObject("customer_pool"),
	};
}
export function fieldExportKey(column: string) {
	return (
		(
			{
				mainProducts: "mainProductCategoryIds",
				customerStage: "customerStageId",
				businessType: "businessTypeId",
				primaryContactEmail: "contact.email",
				primaryContactPhone: "contact.phone",
				primaryContactName: "name",
			} as Record<string, string>
		)[column] ?? column
	);
}

export function fieldExportKeys(column: string) {
	return column === "primaryContactName"
		? ["name", "contact.lastName", "contact.nickname"]
		: [
				column === "companyTags" || column === "personalTags"
					? "customerTags"
					: fieldExportKey(column),
			];
}
