import { parsePhoneNumberFromString } from "libphonenumber-js/min";

export type ParsedLead = {
	name: string;
	domain: string;
	email: string | null;
	personName: string | null;
	phone: string | null;
	leadSource: string | null;
	productInterest: string | null;
	productRange?: string | null;
	country?: string | null;
};

export function splitLeadPhone(value: string) {
	const international = value.trim().replace(/^00\s*(?=\d)/, "+");
	if (!international.startsWith("+")) return null;
	const parsed = parsePhoneNumberFromString(international, { extract: false });
	if (!parsed?.isPossible()) return null;
	const phoneCode = `+${parsed.countryCallingCode}`;
	return {
		phoneCode,
		phone: parsed.formatInternational().slice(phoneCode.length).trimStart(),
	};
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const INTERNATIONAL_PHONE_RE =
	/(?:^|[^\w@])((?:\+|00)[ \t]*\d[\d \t().-]{5,}\d)(?![\w@])/gm;
const LOCAL_PHONE_LINE =
	/^(?:\(\d{2,4}\)[ \t]*|\d{2,4}[ \t.-]+)\d{3,4}[ \t.-]+\d{3,5}$/;
const URL_RE =
	/(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+\.(?:com|net|org|co|io|cn|de|fr|it|es|uk|au|jp|in|com\.cn|co\.uk|com\.au)[a-zA-Z0-9.-]*)/;
const NOISE_DOMAINS = new Set([
	"gmail.com",
	"yahoo.com",
	"hotmail.com",
	"outlook.com",
	"qq.com",
	"163.com",
	"126.com",
	"ingcho.com",
]);

const sourceLabel =
	/^(?:[-*•]\s+)?(?:(?:(?:customer|lead|inquiry)\s+)?source|(?:客户|客戶|线索|線索|询盘|詢盤)?[来來]源)\s*[:：]\s*(.+)$/iu;
const sourceStatement =
	/^(?:(?:(?:the|this)\s+)?(?:inquiry|lead)\s+(?:(?:came|is)\s+from|via|through)\s+|(?:本次|这次|這次|该|該)?(?:询盘|詢盤|客户|客戶|线索|線索)(?:来自|來自|来源于|來源於)\s*)(.+)$/iu;
const tradeShowOrigin =
	/\b(?:we|i)\s+(?:met(?:\s+you)?|(?:found|discovered|saw)\s+(?:you|your\s+company)|visited\s+your\s+(?:booth|stand)|(?:got|received)\s+your\s+(?:card|contact\s+details))\s+at\s+(?:(?:a|the)\s+)?trade[ -]show\b/iu;
const tradeShowSource = /^(?:(?:a|the) )?trade[ -]show$/u;
const companyNameLabel =
	/^(?:[-*•]\s+)?(?:company(?:\s+name)?|organi[sz]ation(?:\s+name)?|公司(?:名称|名稱)?|企业(?:名称)?|企業(?:名稱)?)\s*[:：]\s*(.+)$/iu;
const buyerCompanyStatements = [
	/\b(?:I|[Ww]e)[ \t]+(?:handle[ \t]+(?:sourcing|procurement|purchasing)[ \t]+for|work[ \t]+(?:at|for)|represent)[ \t]+([\p{Lu}\p{N}][\p{L}\p{N}’'-]*(?:[ \t]+(?:[\p{Lu}\p{N}][\p{L}\p{N}’'-]*|&|and|of|de|the)){0,9}?(?:[ \t]+|,[ \t]*)(?:Ltd|LTD|Limited|Inc|INC|Incorporated|LLC|LLP|PLC|Corp|CORP|Corporation|GmbH))(?=$|[\s,.!?;:，。！？；：])/gu,
	/(?:^|[\s，。！？；：])(?:我(?:们|們)?(?:来自|來自)|我(?:们|們)是)[ \t]*([\p{Script=Han}\p{N}·]{1,60}?(?:股份有限公司|有限责任公司|有限責任公司|有限公司))(?=$|[\s,.!?;:，。！？；：])/gu,
];
const contactNameLabel =
	"Contact(?: name)?|Name|联系人姓名|联系人|聯絡人姓名|聯絡人|姓名";
const contactNameLine = new RegExp(
	`^(?:[-*•]\\s+)?(?:${contactNameLabel})\\s*[:：]\\s*(.+)$`,
	"iu",
);
const personalOrAddressLine = new RegExp(
	`^(?:[-*•]\\s+)?(?:${contactNameLabel}|from|email|website|邮箱|郵箱|网址|網址)\\s*[:：]`,
	"iu",
);
const personalIntroduction =
	/\bmy name is[ \t]+([^,.;!?，。；！？\r\n]+?)(?=$|[,.;!?，。；！？\r\n]|[ \t]+(?:and|from|with|at)\b)/giu;
const introducedName =
	/^\p{Lu}[\p{L}\p{M}]*(?:['’-][\p{L}\p{M}]+)*(?:[ \t]+\p{Lu}[\p{L}\p{M}]*(?:['’-][\p{L}\p{M}]+)*){0,4}$/u;

function normalizeLeadText(value: string) {
	return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function withoutAddresses(text: string) {
	return text.replace(
		/https?:\/\/\S+|\S+@\S+|\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:\/\S*)?/gi,
		" ",
	);
}

function mentionsName(text: string, name: string) {
	const normalized = normalizeLeadText(name);
	const literal = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const pattern = /\p{Script=Han}/u.test(normalized)
		? literal
		: `(?:^|[^\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`;
	return new RegExp(pattern, "u").test(
		normalizeLeadText(withoutAddresses(text)),
	);
}

function buyerNameFromIntroduction(lines: readonly string[]): string | null {
	const names = new Map<string, string>();
	for (const line of lines) {
		if (line.startsWith(">") || companyNameLabel.test(line)) continue;
		for (const [, value] of line.matchAll(personalIntroduction)) {
			const name = value?.trim().replace(/[ \t]+/g, " ");
			if (name && introducedName.test(name))
				names.set(normalizeLeadText(name), name);
		}
	}
	return names.size === 1 ? (names.values().next().value ?? null) : null;
}

function buyerCompanyFromProse(lines: readonly string[]): string {
	const names = new Map<string, string>();
	for (const line of lines) {
		if (line.startsWith(">") || personalOrAddressLine.test(line)) continue;
		for (const statement of buyerCompanyStatements) {
			for (const [, name] of line.matchAll(statement)) {
				if (name) names.set(normalizeLeadText(name), name);
			}
		}
	}
	return names.size === 1 ? (names.values().next().value ?? "") : "";
}

export function explicitLeadSource(text: string): string | null {
	const values = new Map<string, string>();
	for (const line of text.split(/\r?\n/)) {
		const content = line.trim();
		const value = (
			sourceLabel.exec(content)?.[1] ??
			sourceStatement.exec(content)?.[1]?.replace(/[.!?。！？]$/u, "")
		)?.trim();
		if (value) values.set(normalizeLeadText(value), value);
	}
	if (
		!values.size &&
		(tradeShowOrigin.test(text) ||
			tradeShowSource.test(normalizeLeadText(text)))
	) {
		return "trade show";
	}
	return values.size === 1 ? (values.values().next().value ?? null) : null;
}

export function matchLeadSourceOption(
	source: string | null,
	options: readonly { name: string }[],
): string | null {
	if (!source) return null;
	const exact = options.find(
		({ name }) => name.toLowerCase() === source.toLowerCase(),
	);
	if (exact) return exact.name;
	const normalized = normalizeLeadText(source);
	const matches = options.filter(
		({ name }) => normalizeLeadText(name) === normalized,
	);
	if (matches.length)
		return matches.length === 1 ? (matches[0]?.name ?? null) : null;
	if (tradeShowSource.test(normalized)) {
		return (
			options.find(({ name }) => name === "展会")?.name ??
			options.find(({ name }) => normalizeLeadText(name) === "exhibition")
				?.name ??
			null
		);
	}
	return null;
}

export function resolveLeadCompanyName(
	text: string,
	local: Pick<ParsedLead, "name" | "personName">,
	extracted: Pick<ParsedLead, "name" | "personName"> | null,
): string {
	if (local.name) return local.name;
	const name = extracted?.name.trim();
	if (!name) return "";
	const normalized = normalizeLeadText(name);
	const contactNames = [local.personName, extracted?.personName];
	if (
		contactNames.some(
			(contact) => contact && normalizeLeadText(contact) === normalized,
		)
	)
		return "";
	const prose = text
		.split(/\r?\n/)
		.filter((line) => !personalOrAddressLine.test(line.trim()))
		.join("\n");
	for (const [, person] of prose.matchAll(personalIntroduction)) {
		if (person && mentionsName(person, name)) return "";
	}
	return mentionsName(prose, name) ? name : "";
}

type LeadContact = Pick<ParsedLead, "personName" | "email" | "phone">;

export function resolveLeadContact(
	text: string,
	local: LeadContact,
	extracted: Pick<LeadContact, "personName" | "email"> | null,
): LeadContact {
	const modelName = extracted?.personName?.trim();
	const modelEmail = extracted?.email?.trim().toLowerCase();
	const contactText = text
		.split(/\r?\n/)
		.filter((line) => !companyNameLabel.test(line.trim()))
		.join("\n");
	const writtenEmail =
		modelEmail &&
		Array.from(text.matchAll(new RegExp(EMAIL_RE, "g"))).some(
			([address]) => address.toLowerCase() === modelEmail,
		);
	return {
		personName:
			local.personName ??
			(modelName && mentionsName(contactText, modelName) ? modelName : null),
		email: writtenEmail ? modelEmail : local.email,
		phone: local.phone,
	};
}

function phoneFrom(text: string): string | null {
	for (const match of text.matchAll(INTERNATIONAL_PHONE_RE)) {
		const candidate = match[1]?.trim();
		if (candidate && splitLeadPhone(candidate)) return candidate;
	}
	return (
		text
			.split(/\r?\n/)
			.map((line) => line.trim())
			.find((line) => LOCAL_PHONE_LINE.test(line)) ?? null
	);
}

export function parseLeadText(text: string): ParsedLead {
	const trimmed = text.trim();
	const lower = trimmed.toLowerCase();

	const emailMatch = trimmed.match(EMAIL_RE);
	const email = emailMatch?.[0]?.toLowerCase() ?? null;
	const domainFromEmail = email?.split("@")[1] ?? null;

	const field = (label: string): string | null => {
		const pattern = new RegExp(
			`(?:^|\\n)[ \\t]*(?:${label})[ \\t]*(?:[:：][ \\t]*|[ \\t]+)([^\\n]+)`,
			"i",
		);
		const match = trimmed.match(pattern);
		const value = match?.[1]?.trim();
		return value && value.length > 0 ? value : null;
	};

	const fieldEmail =
		field("E-mail|Email|电子邮箱|邮箱")?.match(EMAIL_RE)?.[0]?.toLowerCase() ??
		null;
	const fieldPhone = field(
		"Phone|Telephone|Tel|Mobile|Cell|联系电话|电话|手机",
	);
	const lines = trimmed.split(/\r?\n/).map((line) => line.trim());
	const fieldCompany =
		lines.map((line) => companyNameLabel.exec(line)?.[1]).find(Boolean) ??
		buyerCompanyFromProse(lines);

	const fieldName = lines
		.map((line) => contactNameLine.exec(line)?.[1])
		.find(Boolean);
	const personName = fieldName
		? withoutAddresses(fieldName)
				.replace(/[,\s]+/g, " ")
				.trim() || null
		: buyerNameFromIntroduction(lines);

	const phone =
		fieldPhone && fieldPhone.replace(/\D/g, "").length >= 7
			? fieldPhone
			: phoneFrom(trimmed);

	const urlMatch = trimmed.match(URL_RE);
	const domainFromUrl = urlMatch?.[1];
	const urlDomainIsNoise =
		domainFromUrl &&
		(NOISE_DOMAINS.has(domainFromUrl) ||
			/looking|ingcho|chatgpt|wix|wordpress|weebly/i.test(domainFromUrl));

	let domain: string | null = null;
	if (domainFromEmail && !NOISE_DOMAINS.has(domainFromEmail)) {
		domain = domainFromEmail;
	} else if (domainFromUrl && !urlDomainIsNoise) {
		domain = domainFromUrl;
	}

	let productInterest: string | null = null;
	const detailAnchor = lower.indexOf("project details");
	const productAnchor = lower.indexOf("product:");
	const searchFrom = Math.max(detailAnchor + 15, productAnchor, 0);
	const candidates: { index: number; label: string }[] = [];
	for (const keyword of [
		"product",
		"borosilicate",
		"inquiry",
		"quote",
		"looking for",
	]) {
		const idx = lower.indexOf(keyword, searchFrom);
		if (idx >= 0) candidates.push({ index: idx, label: keyword });
	}
	candidates.sort((a, b) => a.index - b.index);
	const firstCandidate = candidates[0];
	if (firstCandidate) {
		const { index } = firstCandidate;
		productInterest = trimmed
			.slice(index, index + 140)
			.replace(/\s+/g, " ")
			.trim()
			.slice(0, 200);
	}

	return {
		name: fieldCompany.replace(/\s+/g, " ").trim(),
		domain: domain ?? "",
		email: fieldEmail ?? email,
		personName,
		phone,
		leadSource: explicitLeadSource(trimmed),
		productInterest,
		productRange: field("Product range|产品范围"),
		country: field("Country(?: or region)?|国家地区|国家/地区|国家"),
	};
}
