import { z } from "zod";
import { customFieldColumn } from "./customer-field-transfer";

const exportColumns = [
	"name",
	"country",
	"industry",
	"website",
	"phone",
	"fax",
	"email",
	"city",
	"customerLevel",
	"leadSource",
	"mainProducts",
	"productInterest",
	"language",
	"timezone",
	"description",
	"customerStage",
	"businessType",
	"customerStarRating",
	"createdAt",
	"updatedAt",
	"purchaseIntent",
	"annualPurchaseBand",
	"customerType",
	"customerGroups",
	"companyTags",
	"personalTags",
	"ownerName",
	"primaryContactName",
	"primaryContactEmail",
	"primaryContactPhone",
] as const;
const defaultColumns: (typeof exportColumns)[number][] = [
	"name",
	"country",
	"industry",
	"website",
	"phone",
];
const columnLabels: Record<string, string> = {
	name: "客户名称",
	country: "国家地区",
	industry: "行业",
	website: "公司网址",
	phone: "电话",
	fax: "传真",
	email: "邮箱",
	city: "城市",
	customerLevel: "客户等级",
	leadSource: "客户来源",
	mainProducts: "主营产品",
	productInterest: "产品兴趣",
	language: "语言",
	timezone: "时区",
	description: "客户描述",
	customerStage: "客户阶段",
	businessType: "业务类型",
	customerStarRating: "客户星级",
	createdAt: "创建时间（UTC）",
	updatedAt: "更新时间（UTC）",
	purchaseIntent: "购买意向",
	annualPurchaseBand: "年度采购额",
	customerType: "客户类型",
	customerGroups: "客户分组",
	companyTags: "公司标签",
	personalTags: "我的标签",
	ownerName: "负责人",
	primaryContactName: "主要联系人",
	primaryContactEmail: "主要联系人邮箱",
	primaryContactPhone: "主要联系人电话",
};

const englishColumnLabels: Record<string, string> = {
	name: "Customer name",
	country: "Country / region",
	industry: "Industry",
	website: "Website",
	phone: "Phone",
	fax: "Fax",
	email: "Email",
	city: "City",
	customerLevel: "Customer level",
	leadSource: "Customer source",
	mainProducts: "Main products",
	productInterest: "Product interest",
	language: "Language",
	timezone: "Timezone",
	description: "Description",
	customerStage: "Customer stage",
	businessType: "Business type",
	customerStarRating: "Customer stars",
	createdAt: "Created at (UTC)",
	updatedAt: "Updated at (UTC)",
	purchaseIntent: "Purchase intent",
	annualPurchaseBand: "Annual purchases",
	customerType: "Customer type",
	customerGroups: "Customer groups",
	companyTags: "Company tags",
	personalTags: "My tags",
	ownerName: "Owner",
	primaryContactName: "Primary contact",
	primaryContactEmail: "Primary contact email",
	primaryContactPhone: "Primary contact phone",
};

export const customerExportInput = z
	.object({
		language: z.enum(["zh", "en"]).optional(),
		ids: z.array(z.string().trim().min(1).max(100)).min(1).max(1000),
		columns: z
			.array(z.union([z.enum(exportColumns), customFieldColumn]))
			.min(1)
			.max(230)
			.refine((columns) => new Set(columns).size === columns.length, {
				message: "导出字段不能重复",
			})
			.optional(),
	})
	.strict()
	.refine((input) => new Set(input.ids).size === input.ids.length, {
		message: "客户不能重复选择",
	});

export function customerExportCsv(
	rows: ({
		name: string;
		country: string | null;
		industry: string | null;
		website: string | null;
		phone: string | null;
	} & Partial<Record<string, unknown>>)[],
	columns: string[] = defaultColumns,
	language: "zh" | "en" = "zh",
	customLabels: Record<string, string> = {},
): string {
	const cell = (value: string | null) => {
		const raw = value ?? "";
		let offset = 0;
		while (
			offset < raw.length &&
			(raw.charCodeAt(offset) <= 31 || /\s/.test(raw[offset] ?? ""))
		)
			offset++;
		const safe = "=+@-".includes(raw[offset] ?? "\uffff") ? `'${raw}` : raw;
		return `"${safe.replaceAll('"', '""')}"`;
	};
	return (
		"\uFEFF" +
		[
			columns.map(
				(column) =>
					customLabels[column] ??
					(language === "zh" ? columnLabels : englishColumnLabels)[column] ??
					column,
			),
			...rows.map((row) =>
				columns.map((column) => {
					const value = row[column];
					return typeof value === "string"
						? value
						: typeof value === "number"
							? String(value)
							: null;
				}),
			),
		]
			.map((row) => row.map(cell).join(","))
			.join("\r\n") +
		"\r\n"
	);
}
