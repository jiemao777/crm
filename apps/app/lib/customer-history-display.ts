import { customerAnnualPurchaseOptions } from "./customer-annual-purchase";
import { customerPurchaseIntentOptions } from "./customer-purchase-intent";
import { localizeUiText } from "./ui-text";

export type CustomerHistoryLanguage = "zh" | "zh-Hant" | "en";

const KIND_LABELS: Record<string, [string, string]> = {
	COMPANY_EDIT: ["编辑公司信息", "Edited company"],
	CONTACT_CREATE: ["创建联系人", "Created contact"],
	CONTACT_EDIT: ["编辑联系人", "Edited contact"],
	RELEASE: ["移入公海", "Released to public pool"],
	AUTO_RELEASE: ["规则移入公海", "Automatic release"],
	CLAIM: ["领取客户", "Claimed customer"],
};

const FIELD_LABELS: Record<string, [string, string]> = {
	nickname: ["昵称", "Nickname"],
	mainProductCategoryIds: ["主营产品", "Main products"],
	poolGroup: ["公海组", "Pool group"],
	purchaseIntent: ["采购意向", "Purchase intent"],
	annualPurchaseBand: ["年采购额", "Annual purchase band"],
	owner: ["跟进人", "Owner"],
	starRating: ["客户星级", "Star rating"],
	leadSource: ["客户来源", "Customer source"],
	groups: ["客户分组", "Groups"],
	companyTags: ["公司标签", "Company tags"],
	mergedCustomer: [
		"客户合并（来源 → 主客户）",
		"Customer merge (source → main)",
	],
	name: ["公司名称", "Company name"],
	shortName: ["公司简称", "Short name"],
	customerNumber: ["客户编号", "Customer number"],
	address: ["详细地址", "Address"],
	fax: ["传真", "Fax"],
	country: ["国家地区", "Country"],
	city: ["城市", "City"],
	industry: ["行业", "Industry"],
	website: ["网站", "Website"],
	description: ["客户描述", "Description"],
	language: ["语言", "Language"],
	timezone: ["时区", "Time zone"],
	email: ["邮箱", "Email"],
	phone: ["电话", "Phone"],
	title: ["职位", "Title"],
	linkedinUrl: ["LinkedIn", "LinkedIn"],
	facebookUrl: ["Facebook", "Facebook"],
	twitterUrl: ["Twitter", "Twitter"],
	githubUrl: ["GitHub", "GitHub"],
	gender: ["性别", "Gender"],
	notes: ["备注", "Notes"],
	firstName: ["名字", "First name"],
	lastName: ["姓氏", "Last name"],
	stage: ["客户阶段", "Stage"],
	businessType: ["客户类型", "Business type"],
	customerType: ["客户分类", "Classification"],
};

const CUSTOMER_TYPE_LABELS: Record<string, [string, string]> = {
	LEAD: ["潜在客户", "Lead"],
	BUYER: ["买家", "Buyer"],
	DISTRIBUTOR: ["经销商", "Distributor"],
	AGENT: ["代理商", "Agent"],
	CUSTOMER: ["客户", "Customer"],
};

export function customerHistoryKindLabel(
	kind: string,
	language: CustomerHistoryLanguage,
): string {
	const label = KIND_LABELS[kind];
	return label ? localizeUiText(language, label[0], label[1]) : kind;
}

export function customerHistoryFieldLabel(
	field: string,
	language: CustomerHistoryLanguage,
): string {
	const label = FIELD_LABELS[field];
	return label ? localizeUiText(language, label[0], label[1]) : field;
}

export function customerHistoryFieldValue(
	field: string,
	entry: string | string[] | null,
	language: CustomerHistoryLanguage,
	productPaths?: string[],
): string {
	const zh = language !== "en";
	if (field === "mainProductCategoryIds" && productPaths)
		return productPaths.join("、") || "—";
	if (Array.isArray(entry)) return entry.join("、") || "—";
	if (!entry) return "—";
	if (field === "customerType") {
		const label = CUSTOMER_TYPE_LABELS[entry];
		return label ? localizeUiText(language, label[0], label[1]) : entry;
	}
	const options =
		field === "purchaseIntent"
			? customerPurchaseIntentOptions(zh ? "zh" : "en")
			: field === "annualPurchaseBand"
				? customerAnnualPurchaseOptions(zh ? "zh" : "en")
				: [];
	return options.find((item) => item.value === entry)?.label ?? entry;
}
