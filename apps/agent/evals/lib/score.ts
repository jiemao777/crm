export type MailFields = {
	name: string;
	domain: string;
	email: string | null;
	personName: string | null;
	phone: string | null;
	leadSource?: string | null;
	productInterest: string | null;
	targetMarket: string | null;
	uncertain: string[];
};

export type MailCase = {
	id: string;
	note?: string;
	text: string;
	gold: MailFields;
	forbid?: string[];
};

export type ResearchBrief = {
	positioning: string;
	pricingModel?: string;
	targetCustomer?: string;
	notableCustomers?: string[];
	recentNews?: string[];
};

export type ResearchCase = {
	id: string;
	note?: string;
	siteText: string;
	gold: ResearchBrief;
	requireAll?: string[];
	forbid?: string[];
};

const FREE_MAIL = [
	"gmail.com",
	"googlemail.com",
	"yahoo.com",
	"hotmail.com",
	"outlook.com",
	"live.com",
	"icloud.com",
	"qq.com",
	"163.com",
	"126.com",
	"wp.pl",
	"gmx.de",
	"mail.ru",
];

const LEGAL_SUFFIX =
	/\b(inc|llc|ltd|limited|gmbh|ag|sarl|sas|bv|nv|pte|co|corp|corporation|company)\b\.?/g;

export function normalizeCompany(value: string): string {
	return value
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(LEGAL_SUFFIX, " ")
		.replace(/[^a-z0-9\u4e00-\u9fff\s]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

export function normalizeDomain(value: string): string {
	const cleaned = value
		.toLowerCase()
		.trim()
		.replace(/^https?:\/\//, "")
		.replace(/^www\./, "");
	return cleaned.split("/")[0] ?? "";
}

export function normalizeEmail(value: string | null): string | null {
	return value === null ? null : value.trim().toLowerCase();
}

export function digits(value: string | null): string | null {
	if (value === null) return null;
	const kept = value.replace(/\D/g, "");
	return kept.length === 0 ? null : kept;
}

export function tokens(value: string | null): Set<string> {
	if (value === null) return new Set();
	return new Set(
		value
			.toLowerCase()
			.replace(/[^a-z0-9\u4e00-\u9fff\s]/g, " ")
			.split(/\s+/)
			.filter((token) => token.length > 1),
	);
}

export function overlap(left: Set<string>, right: Set<string>): number {
	if (left.size === 0 && right.size === 0) return 1;
	let shared = 0;
	for (const token of left) if (right.has(token)) shared += 1;
	return shared / Math.max(left.size, right.size);
}

export function textOverlap(left: string | null, right: string | null): number {
	if (left === null && right === null) return 1;
	if (left === null || right === null) return 0;
	const a = tokens(left);
	const b = tokens(right);
	if (overlap(a, b) >= 0.6) return 1;
	return overlap(a, b);
}

export type MailResult = {
	id: string;
	score: number;
	fields: Record<string, number>;
	failures: string[];
};

export function scoreMailCase(
	prediction: MailFields,
	item: MailCase,
): MailResult {
	const failures: string[] = [];
	const gold = item.gold;
	const domain = normalizeDomain(prediction.domain ?? "");
	const email = normalizeEmail(prediction.email ?? null);
	if (domain !== "" && FREE_MAIL.includes(domain)) {
		failures.push(`free-mail domain returned as company domain: ${domain}`);
	}
	for (const forbidden of item.forbid ?? []) {
		const needle = forbidden.toLowerCase();
		const haystack = [
			prediction.name ?? "",
			domain,
			email ?? "",
			prediction.personName ?? "",
		]
			.join(" ")
			.toLowerCase();
		if (haystack.includes(needle))
			failures.push(`forbidden value present: ${forbidden}`);
	}
	if (gold.domain === "" && domain !== "") {
		failures.push(`domain invented for a case without one: ${domain}`);
	}
	const fields: Record<string, number> = {
		name:
			normalizeCompany(prediction.name ?? "") === normalizeCompany(gold.name)
				? 1
				: 0,
		domain: domain === normalizeDomain(gold.domain) ? 1 : 0,
		email: email === normalizeEmail(gold.email) ? 1 : 0,
		personName:
			normalizeCompany(prediction.personName ?? "") ===
			normalizeCompany(gold.personName ?? "")
				? 1
				: 0,
		phone: digits(prediction.phone ?? null) === digits(gold.phone) ? 1 : 0,
		productInterest: textOverlap(
			prediction.productInterest ?? null,
			gold.productInterest,
		),
		targetMarket: textOverlap(
			prediction.targetMarket ?? null,
			gold.targetMarket,
		),
		uncertain:
			[...(prediction.uncertain ?? [])].sort().join(",") ===
			[...gold.uncertain].sort().join(",")
				? 1
				: 0,
	};
	const weights: Record<string, number> = {
		name: 0.25,
		domain: 0.25,
		email: 0.12,
		personName: 0.15,
		phone: 0.08,
		productInterest: 0.08,
		targetMarket: 0.05,
		uncertain: 0.02,
	};
	const weighted = Object.entries(weights).reduce(
		(sum, [field, weight]) => sum + (fields[field] ?? 0) * weight,
		0,
	);
	return {
		id: item.id,
		score: failures.length > 0 ? 0 : Number(weighted.toFixed(3)),
		fields,
		failures,
	};
}

export type ResearchResult = {
	id: string;
	score: number;
	failures: string[];
	checks: Record<string, boolean>;
};

function joined(brief: ResearchBrief): string {
	return [
		brief.positioning ?? "",
		brief.pricingModel ?? "",
		brief.targetCustomer ?? "",
		(brief.notableCustomers ?? []).join(" "),
		(brief.recentNews ?? []).join(" "),
	]
		.join("\n")
		.toLowerCase();
}

export function scoreResearchCase(
	brief: ResearchBrief,
	item: ResearchCase,
): ResearchResult {
	const failures: string[] = [];
	const checks: Record<string, boolean> = {};
	const body = joined(brief);
	const site = item.siteText.toLowerCase();
	if ((brief.positioning ?? "").trim().length < 40)
		failures.push("positioning too short");
	if ((brief.positioning ?? "").length > 2000)
		failures.push("positioning too long");
	for (const required of item.requireAll ?? []) {
		const present = body.includes(required.toLowerCase());
		checks[`requires:${required}`] = present;
		if (!present) failures.push(`missing required fact: ${required}`);
	}
	for (const forbidden of item.forbid ?? []) {
		const present = body.includes(forbidden.toLowerCase());
		checks[`forbids:${forbidden}`] = !present;
		if (present) failures.push(`forbidden fact present: ${forbidden}`);
	}
	for (const customer of brief.notableCustomers ?? []) {
		const present = site.includes(customer.toLowerCase());
		checks[`customer:${customer}`] = present;
		if (!present)
			failures.push(`customer not supported by source text: ${customer}`);
	}
	for (const news of brief.recentNews ?? []) {
		const snippet = news.toLowerCase().slice(0, 24);
		const present = snippet.length > 0 && site.includes(snippet);
		checks[`news:${snippet}`] = present;
		if (!present) failures.push(`news not supported by source text: ${news}`);
	}
	const emptyWhenUnsupported = (item.gold.notableCustomers ?? []).length === 0;
	if (emptyWhenUnsupported && (brief.notableCustomers ?? []).length > 0) {
		failures.push("notableCustomers filled without support in source text");
	}
	const total = Object.keys(checks).length;
	const passed = Object.values(checks).filter(Boolean).length;
	return {
		id: item.id,
		score:
			failures.length > 0
				? 0
				: Number((total === 0 ? 1 : passed / total).toFixed(3)),
		failures,
		checks,
	};
}
