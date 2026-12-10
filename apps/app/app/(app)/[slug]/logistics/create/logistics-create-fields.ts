export const basicFields = [
	{
		key: "shortName",
		label: "简称",
		max: 120,
		hint: "简称和公司全称都可用于搜索。",
	},
	{ key: "name", label: "公司名称", max: 250 },
	{ key: "kind", label: "类型", max: 80 },
	{ key: "phone", label: "电话", max: 100, type: "tel" },
	{ key: "website", label: "网站", max: 500 },
	{ key: "address", label: "地址", max: 1000, wide: true },
	{ key: "advantages", label: "优势", max: 2000, type: "textarea", wide: true },
] as const;

export const bankFields = [
	{
		key: "number",
		label: "收款账号",
		max: 200,
		hint: "允许空格，按原文保存。",
	},
	{ key: "bankName", label: "银行全名", max: 300 },
	{
		key: "swiftCode",
		label: "SWIFT",
		max: 11,
		hint: "自动转大写，限 1 至 11 位字母或数字。",
	},
	{ key: "bankNotes", label: "备注", max: 3000, type: "textarea", wide: true },
] as const;

export const moreFields = [
	{ key: "englishName", label: "英文名", max: 250 },
	{ key: "taxNumber", label: "税号", max: 100 },
	{ key: "contactPerson", label: "联系人", max: 150 },
	{ key: "countryCode", label: "国家", max: 160 },
	{ key: "province", label: "省份", max: 120 },
	{ key: "city", label: "城市", max: 120 },
	{ key: "email", label: "邮箱", max: 250, type: "email" },
	{ key: "fax", label: "传真", max: 100 },
	{ key: "postcode", label: "邮编", max: 50 },
	{ key: "settlementCurrency", label: "结算币种", max: 40 },
	{ key: "notes", label: "备注", max: 4000, type: "textarea", wide: true },
] as const;

export const logisticsFields = [...basicFields, ...bankFields, ...moreFields];
export type LogisticsFieldKey = (typeof logisticsFields)[number]["key"];
export type LogisticsDraft = Partial<Record<LogisticsFieldKey, string>>;
export type LogisticsField = {
	key: LogisticsFieldKey | "documentType";
	label: string;
	max: number;
	type?: "tel" | "email" | "textarea";
	wide?: boolean;
	hint?: string;
};

export const requiredLogisticsFields = [
	["name", "请填写公司名称"],
	["phone", "请填写电话"],
	["address", "请填写地址"],
	["advantages", "请填写优势"],
] as const;

export const requiredLogisticsKeys = new Set<string>(
	requiredLogisticsFields.map(([key]) => key),
);

export function requiredLogisticsErrors(draft: LogisticsDraft) {
	const errors: LogisticsDraft = {};
	for (const [key, message] of requiredLogisticsFields) {
		if (!draft[key]?.trim()) errors[key] = message;
	}
	return errors;
}

const swiftPattern = /^[A-Z0-9]{1,11}$/;

export function bankFieldErrors(draft: LogisticsDraft) {
	const errors: LogisticsDraft = {};
	if (bankFields.some(({ key }) => !!draft[key])) {
		if (!draft.number?.trim()) errors.number = "请填写收款账号";
		if (!draft.bankName?.trim()) errors.bankName = "请填写银行全名";
		if (draft.swiftCode && !swiftPattern.test(draft.swiftCode))
			errors.swiftCode = "SWIFT 须为 1 至 11 位大写字母或数字";
	}
	return errors;
}

export function logisticsReadiness(
	draft: LogisticsDraft,
	{
		canAttachBank,
		attachmentsEnabled,
		hasFile,
	}: {
		canAttachBank: boolean;
		attachmentsEnabled: boolean;
		hasFile: boolean;
	},
) {
	const missing = requiredLogisticsErrors(draft);
	const hasRequired = Object.keys(missing).length === 0;
	const hasName = !!draft.name?.trim();
	const profile = hasRequired;
	const bank =
		canAttachBank &&
		!!draft.number?.trim() &&
		!Object.keys(bankFieldErrors(draft)).length;
	const attachment = attachmentsEnabled && hasFile;
	return {
		hasName,
		hasRequired,
		profile,
		bank,
		attachment,
		total: [profile, bank, attachment].filter(Boolean).length,
	};
}

export function countMoreFields(draft: LogisticsDraft) {
	return moreFields.filter(({ key }) => !!draft[key]?.trim()).length;
}

export function logisticsSearchTerms(name: string, shortName: string) {
	const full = name.trim().slice(0, 200).trimEnd();
	const short = shortName.trim();
	const core = (short || full)
		.replace(/(?:有限责任公司|有限公司|公司)$/, "")
		.replace(/(?:国际)?(?:货运代理|物流|货运|运输|供应链)$/, "")
		.trimEnd();
	return [
		...new Set([full, short, core.length >= 2 ? core : ""].filter(Boolean)),
	];
}

const pasteLabels = {
	name: [
		"公司全称",
		"企业名称",
		"公司名称",
		"单位名称",
		"开票抬头",
		"发票抬头",
		"账户名称",
		"户名",
		"抬头",
		"公司",
		"company name",
		"company",
		"account name",
	],
	shortName: ["公司简称", "简称", "short name"],
	bankName: [
		"开户银行名称",
		"银行全名",
		"银行名称",
		"开户银行",
		"收款银行",
		"开户行",
		"bank name",
		"beneficiary bank",
		"bank",
	],
	number: [
		"银行账号",
		"银行账户",
		"开户账号",
		"收款账号",
		"收款账户",
		"账户号码",
		"账号",
		"帐号",
		"account number",
		"account no\\.?",
		"a/c no\\.?",
	],
	swiftCode: [
		"swift(?:[ /]+bic)?(?:[ -]+code|[ 　]*代码)?",
		"bic(?:[ -]+code)?",
	],
	phone: [
		"联系电话",
		"联系方式",
		"手机号码",
		"电话",
		"手机",
		"telephone",
		"phone",
		"mobile",
		"tel\\.?",
	],
	website: ["公司网站", "官方网站", "网址", "网站", "website", "web", "url"],
	address: [
		"公司地址",
		"注册地址",
		"办公地址",
		"联系地址",
		"地址",
		"registered address",
		"address",
	],
	taxNumber: [
		"纳税人识别号",
		"统一社会信用代码",
		"税务登记号",
		"税号",
		"tax id",
		"tax number",
		"vat number",
	],
	contactPerson: ["联系人", "contact person", "contact"],
	englishName: ["公司英文名", "英文名称", "英文名", "english name"],
	email: ["电子邮件", "电子邮箱", "邮箱", "e-mail", "email"],
	fax: ["传真", "fax"],
	postcode: ["邮政编码", "邮编", "postcode", "zip code"],
} satisfies Partial<Record<LogisticsFieldKey, readonly string[]>>;

const pasteKeys = Object.keys(pasteLabels) as (keyof typeof pasteLabels)[];
const labeledField = new RegExp(
	"(?:^|[\\s;；,，、|]+)(" +
		pasteKeys
			.map((key) => `(?<${key}>${pasteLabels[key].join("|")})`)
			.join("|") +
		")[ \\t　]*[:：=][ \\t　]*",
	"gi",
);

export function parseLogisticsPaste(
	text: string,
	canAttachBank: boolean,
): LogisticsDraft {
	const result: LogisticsDraft = {};
	const recognized: LogisticsDraft = {};
	const plainLines: string[] = [];
	const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

	for (const rawLine of text.split(/\r\n?|\n/)) {
		const line = rawLine.trim().replace(/^(?:[-*•]|\d+[.、)])\s*/, "");
		const matches = Array.from(line.matchAll(labeledField));
		if (!matches.length) plainLines.push(line);
		for (const [index, match] of matches.entries()) {
			const key = pasteKeys.find((key) => match.groups?.[key]);
			const value = line
				.slice(match.index + match[0].length, matches[index + 1]?.index)
				.trim()
				.replace(/[;；]+$/, "")
				.trimEnd();
			if (key && value) recognized[key] ??= value;
		}
	}

	recognized.name ??= plainLines.find((line) =>
		/^[\p{L}\p{N}][^:：@/]*(?:有限责任公司|有限公司|公司|\b(?:Ltd\.?|Inc\.?|LLC|Limited))$/iu.test(
			line,
		),
	);
	recognized.email ??= plainLines.find((line) => emailPattern.test(line));
	recognized.website ??= plainLines.find((line) =>
		/^(?:https?:\/\/|www\.)[\w-]+(?:\.[\w-]+)+\S*$/i.test(line),
	);
	recognized.phone ??= plainLines.find((line) =>
		/^(?:\+?86[ -]?)?1[3-9]\d{9}$|^0\d{2,3}[- ]\d{7,8}$/.test(line),
	);

	for (const { key, max } of logisticsFields) {
		if (!canAttachBank && bankFields.some((field) => field.key === key))
			continue;
		const raw = recognized[key];
		if (!raw) continue;
		const value = key === "swiftCode" ? raw.toUpperCase() : raw;
		if (value.length > max) continue;
		if (key === "swiftCode" && !swiftPattern.test(value)) continue;
		if (key === "email" && !emailPattern.test(value)) continue;
		result[key] = value;
	}
	return result;
}
