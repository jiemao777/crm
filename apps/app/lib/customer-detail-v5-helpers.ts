export type CustomerProfileCompletenessSource = {
	description?: string | null;
	industry?: string | null;
	purchaseIntent?: string | null;
	annualPurchaseBand?: string | null;
	mainProductCategoryIds?: readonly string[] | null;
	mainProducts?: readonly unknown[] | null;
	productInterest?: string | null;
	targetMarkets?: string | null;
	leadSource?: string | null;
};

export type CustomerProfileCompleteness = {
	percent: number;
	filled: number;
	total: number;
	missingLabels: string[];
};

export type FollowUpRhythm = {
	tone: "active" | "warning";
	label: string;
};

const DAY_MS = 86_400_000;

function hasText(value: string | null | undefined): boolean {
	return typeof value === "string" && value.trim().length > 0;
}

function hasItems(value: readonly unknown[] | null | undefined): boolean {
	return Array.isArray(value) && value.length > 0;
}

export function computeCustomerProfileCompleteness(
	company: CustomerProfileCompletenessSource,
): CustomerProfileCompleteness {
	const fields: { label: string; filled: boolean }[] = [
		{ label: "公司简介", filled: hasText(company.description) },
		{ label: "所属行业", filled: hasText(company.industry) },
		{ label: "采购意向", filled: hasText(company.purchaseIntent) },
		{ label: "年采购额", filled: hasText(company.annualPurchaseBand) },
		{
			label: "主营产品",
			filled:
				hasItems(company.mainProductCategoryIds) ||
				hasItems(company.mainProducts),
		},
		{ label: "意向产品", filled: hasText(company.productInterest) },
		{ label: "目标市场", filled: hasText(company.targetMarkets) },
		{ label: "客户来源", filled: hasText(company.leadSource) },
	];
	const filled = fields.filter((field) => field.filled).length;
	const total = fields.length;
	return {
		percent: total === 0 ? 0 : Math.round((filled / total) * 100),
		filled,
		total,
		missingLabels: fields
			.filter((field) => !field.filled)
			.map((field) => field.label),
	};
}

function toDate(value: string | Date): Date | null {
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

function localDayNumber(date: Date): number {
	return (
		Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS
	);
}

function elapsedDays(from: Date, now: Date): number {
	return Math.max(0, Math.round(localDayNumber(now) - localDayNumber(from)));
}

export function computeFollowUpRhythm(
	createdAt: string | Date,
	lastActivityAt?: string | Date | null,
): FollowUpRhythm {
	const now = new Date();
	if (lastActivityAt !== null && lastActivityAt !== undefined) {
		const lastActivity = toDate(lastActivityAt);
		if (lastActivity) {
			const days = elapsedDays(lastActivity, now);
			if (days > 14)
				return { tone: "warning", label: `已 ${days} 天未跟进` };
			return {
				tone: "active",
				label: days === 0 ? "最近互动：今天" : `最近互动：${days} 天前`,
			};
		}
	}
	const created = toDate(createdAt);
	const days = created ? elapsedDays(created, now) : 0;
	return { tone: "warning", label: `尚未联系 · 建档 ${days} 天` };
}
