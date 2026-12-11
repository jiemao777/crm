type FieldDefinition = {
	key: string;
	label: string;
	max: number;
	type?: "text" | "tel" | "email" | "number" | "textarea" | "select";
	wide?: boolean;
	hint?: string;
	pattern?: string;
};

export const basicFields = [
	{
		key: "businessCategory",
		label: "业务类别",
		max: 40,
		type: "select",
	},
	{
		key: "shortName",
		label: "供应商简称",
		max: 160,
		hint: "填写业务常用简称，搜索时可与公司全称一起匹配。",
	},
	{ key: "name", label: "公司名称", max: 300 },
	{ key: "phone", label: "电话", max: 100, type: "tel" },
	{ key: "website", label: "网站", max: 1000 },
	{ key: "salespersonId", label: "负责业务员", max: 100, type: "select" },
	{ key: "address", label: "地址", max: 1000, wide: true },
	{
		key: "productScope",
		label: "产品范围",
		max: 1600,
		type: "textarea",
		wide: true,
	},
	{ key: "advantages", label: "优势", max: 2000, type: "textarea", wide: true },
] as const satisfies readonly FieldDefinition[];

export const contactFields = [
	{ key: "contactName", label: "名字", max: 200 },
	{ key: "contactPhone", label: "电话", max: 100, type: "tel" },
	{ key: "contactMobile", label: "手机", max: 100, type: "tel" },
	{ key: "contactWechat", label: "微信", max: 100 },
] as const satisfies readonly FieldDefinition[];

export const bankFields = [
	{
		key: "number",
		label: "收款账号",
		max: 200,
		hint: "允许空格，按原文保存。填写任一银行项时，须同时填写账号和银行全名。",
	},
	{ key: "bankName", label: "银行全名", max: 300 },
	{
		key: "swiftCode",
		label: "SWIFT",
		max: 11,
		pattern: "[A-Z0-9]{1,11}",
		hint: "自动转为大写，填写 1 至 11 位字母或数字。",
	},
	{ key: "bankNotes", label: "银行备注", max: 3000, type: "textarea" },
] as const satisfies readonly FieldDefinition[];

export const moreFields = [
	{ key: "legalName", label: "法定名称", max: 300 },
	{ key: "countryCode", label: "国家", max: 160, type: "select" },
	{ key: "province", label: "省份", max: 160 },
	{ key: "city", label: "城市", max: 160 },
	{ key: "email", label: "邮箱", max: 320, type: "email" },
	{ key: "whatsapp", label: "WhatsApp", max: 100 },
	{ key: "defaultCurrency", label: "结算币种", max: 40, type: "select" },
	{ key: "incoterm", label: "贸易术语", max: 40, type: "select" },
	{ key: "paymentNetDays", label: "账期天数", max: 4, type: "number" },
	{ key: "paymentTerms", label: "付款条款", max: 400 },
	{ key: "notes", label: "备注", max: 10000, type: "textarea", wide: true },
] as const satisfies readonly FieldDefinition[];

const fields = [...basicFields, ...contactFields, ...bankFields, ...moreFields];
export type SupplierFieldKey = (typeof fields)[number]["key"];
export type SupplierFieldDefinition = FieldDefinition & {
	key: SupplierFieldKey;
};
export type SupplierValues = Partial<Record<SupplierFieldKey, string>>;
export type SupplierErrors = Partial<Record<SupplierFieldKey | "file", string>>;

export const requiredSupplierFields = [
	["businessCategory", "请选择业务类别"],
	["shortName", "请填写供应商简称"],
	["name", "请填写公司名称"],
	["phone", "请填写电话"],
	["salespersonId", "请选择负责业务员"],
	["address", "请填写地址"],
	["productScope", "请填写产品范围"],
	["advantages", "请填写优势"],
	["contactName", "请填写主联系人名字"],
	["contactPhone", "请填写主联系人电话"],
	["contactMobile", "请填写主联系人手机"],
	["contactWechat", "请填写主联系人微信"],
] as const;

export const requiredSupplierKeys = new Set<string>(
	requiredSupplierFields.map(([key]) => key),
);

export function requiredSupplierIssues(values: SupplierValues): SupplierErrors {
	const issues: SupplierErrors = {};
	for (const [key, message] of requiredSupplierFields) {
		if (!values[key]?.trim()) issues[key] = message;
	}
	return issues;
}

const swiftPattern = /^[A-Z0-9]{1,11}$/;

export function bankIssues(values: SupplierValues): SupplierErrors {
	const issues: SupplierErrors = {};
	if (!bankFields.some(({ key }) => values[key])) return issues;
	if (!values.number?.trim()) issues.number = "请填写收款账号";
	if (!values.bankName?.trim()) issues.bankName = "请填写银行全名";
	if (values.swiftCode && !swiftPattern.test(values.swiftCode))
		issues.swiftCode = "SWIFT 须为 1 至 11 位大写字母或数字";
	return issues;
}

export function supplierReadiness(
	values: SupplierValues,
	capabilities: { canAttachBank: boolean; attachmentsEnabled: boolean },
	hasValidFile: boolean,
) {
	const missing = requiredSupplierIssues(values);
	const required = Object.keys(missing).length === 0;
	const basic = required;
	const bank = Boolean(
		capabilities.canAttachBank &&
			values.number?.trim() &&
			values.bankName?.trim() &&
			Object.keys(bankIssues(values)).length === 0,
	);
	const attachment = capabilities.attachmentsEnabled && hasValidFile;
	return {
		required,
		missingCount: Object.keys(missing).length,
		basic,
		bank,
		attachment,
		score: [basic, bank, attachment].filter(Boolean).length,
	};
}

export function countMoreFields(values: SupplierValues) {
	return moreFields.filter(({ key }) => Boolean(values[key]?.trim())).length;
}

export const attachmentFormats =
	".pdf,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx,.xls,.xlsx,.csv";

export function attachmentIssue(file: Pick<File, "name" | "size"> | null) {
	if (
		file &&
		(!file.size ||
			file.size > 20 * 1024 * 1024 ||
			!attachmentFormats
				.split(",")
				.includes(file.name.slice(file.name.lastIndexOf(".")).toLowerCase()))
	)
		return "请选择支持格式的非空文件，最大 20 MB";
}

const pasteFields = [
	[
		"name",
		"供应商名称|公司全称|公司抬头|公司名称|企业名称|单位名称|开票名称|发票抬头|开票抬头|公司|单位|抬头|Company Name|Company",
	],
	["shortName", "供应商简称|公司简称|简称"],
	["legalName", "法定名称|Legal Name"],
	[
		"bankName",
		"开户银行|收款银行|开户行|银行全名|银行名称|银行|Beneficiary Bank|Bank Name|Bank",
	],
	[
		"number",
		"银行账户号码|银行账户|银行账号|银行帐号|开户账号|开户帐号|收款账号|收款帐号|对公账户|对公账号|账户号码|账户|账号|帐号|Account Number|Account No\\.?|A/C No\\.?",
	],
	[
		"swiftCode",
		"SWIFT(?: *[/／] *BIC)?(?: *(?:Code|代码|编码))?|BIC(?: *Code)?",
	],
	[
		"phone",
		"联系电话|公司电话|电话号码|手机号码|手机|电话|Tel\\.?|Telephone|Phone|Mobile",
	],
	["email", "电子邮箱|电子邮件|邮箱|邮件|E-?mail"],
	["website", "公司网站|公司网址|官方网站|官网|网站|网址|Website|Web"],
	["address", "公司注册地址|公司地址|注册地址|详细地址|联系地址|地址|Address"],
	["whatsapp", "WhatsApp"],
] as const satisfies readonly (readonly [SupplierFieldKey, string])[];

const ignoredLabels =
	"纳税人识别号|统一社会信用代码|社会信用代码|税务登记号|税号|联系人|微信号|微信|传真|邮编|联行号|开户名|账户名称|收款人|备注|Tax ID|VAT(?: No\\.?)?|Contact|Fax|Postal Code|Notes";
const pasteLabels = new RegExp(
	`(^|[\\s,，;；、|｜])(?:${pasteFields.map(([, aliases]) => `(${aliases})`).join("|")}|(?:${ignoredLabels}))[ \\t]*[:：][ \\t]*`,
	"gim",
);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseSupplierPaste(text: string, canAttachBank: boolean) {
	const values: SupplierValues = {};
	const matches = [...text.matchAll(pasteLabels)];
	for (const [index, match] of matches.entries()) {
		const field = pasteFields[match.slice(2).findIndex(Boolean)]?.[0];
		if (
			!field ||
			values[field] ||
			(!canAttachBank && bankFields.some(({ key }) => key === field))
		)
			continue;
		const line = text.slice(
			match.index + match[0].length,
			matches[index + 1]?.index,
		);
		const value =
			line
				.trim()
				.split(/\r?\n/, 1)[0]
				?.replace(/[,，;；、|｜]+$/, "")
				.trim() ?? "";
		const definition = fields.find(({ key }) => key === field);
		if (!value || !definition || value.length > definition.max) continue;
		if (field === "email" && !emailPattern.test(value)) continue;
		if (field === "swiftCode" && !swiftPattern.test(value.toUpperCase()))
			continue;
		values[field] = field === "swiftCode" ? value.toUpperCase() : value;
	}
	for (const line of text.split(/\r?\n/).map((line) => line.trim())) {
		if (
			!values.name &&
			/^(?!.*[:：<>])[^\d]{2,160}(?:公司|工厂|商行|事务所|Co\.,?\s*Ltd\.?|Limited|LLC|Inc\.?)$/i.test(
				line,
			)
		)
			values.name = line;
		if (!values.email && line.length <= 320 && emailPattern.test(line))
			values.email = line;
		if (
			!values.website &&
			line.length <= 1000 &&
			/^(?:https?:\/\/|www\.)[^\s<>]+$/i.test(line)
		)
			values.website = line;
		if (
			!values.phone &&
			/^\+?[\d(][\d ()-]{5,38}\d$/.test(line) &&
			line.replace(/\D/g, "").length <= 15
		)
			values.phone = line;
	}
	return values;
}
