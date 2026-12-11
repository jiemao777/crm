export type V5TabCountsInput = {
	activityCount?: number | null;
	dealsCount?: number | null;
	contactsCount?: number | null;
	samplesCount?: number | null;
};

export type V5TabCounts = {
	activity: number | null;
	deals: number | null;
	samples: number | null;
	contacts: number | null;
};

export function normalizeV5TabCount(count?: number | null): number | null {
	if (typeof count !== "number" || !Number.isFinite(count) || count < 0)
		return null;
	return Math.trunc(count);
}

export function formatV5TabLabel(
	baseLabel: string,
	count?: number | null,
): string {
	const label = baseLabel.trim();
	const normalized = normalizeV5TabCount(count);
	return normalized === null ? label : `${label} (${normalized})`;
}

export function buildV5TabCounts(input: V5TabCountsInput): V5TabCounts {
	return {
		activity: normalizeV5TabCount(input.activityCount),
		deals: normalizeV5TabCount(input.dealsCount),
		samples: normalizeV5TabCount(input.samplesCount),
		contacts: normalizeV5TabCount(input.contactsCount),
	};
}

export const PINNED_TIP_MAX_LENGTH = 72;

export type CustomerTipSummarySource = {
	id?: string | null;
	threadId?: string | null;
	title?: string | null;
	subject?: string | null;
	text?: string | null;
	body?: string | null;
	content?: string | null;
	message?: {
		subject?: string | null;
		snippet?: string | null;
	} | null;
};

export type PinnedCustomerTip = {
	id: string;
	text: string;
};

function normalizeTipText(value?: string | null): string {
	if (typeof value !== "string") return "";
	return value.replace(/\s+/g, " ").trim();
}

export function truncatePinnedTipText(
	text: string,
	maxLength: number = PINNED_TIP_MAX_LENGTH,
): string {
	const normalized = normalizeTipText(text);
	if (!normalized) return "";
	const limit = Math.trunc(maxLength);
	if (!Number.isFinite(limit) || limit <= 0) return "";
	const characters = Array.from(normalized);
	if (characters.length <= limit) return normalized;
	return `${characters
		.slice(0, limit - 1)
		.join("")
		.trimEnd()}…`;
}

function firstTipText(row: CustomerTipSummarySource): string {
	const candidates = [
		row.message?.subject,
		row.title,
		row.subject,
		row.text,
		row.body,
		row.content,
		row.message?.snippet,
	];
	for (const candidate of candidates) {
		const text = normalizeTipText(candidate);
		if (text) return text;
	}
	return "";
}

export function extractPinnedTipSummary(
	rows: readonly CustomerTipSummarySource[] | null | undefined,
	maxLength: number = PINNED_TIP_MAX_LENGTH,
): PinnedCustomerTip | null {
	if (!rows?.length) return null;
	for (const [index, row] of rows.entries()) {
		const text = truncatePinnedTipText(firstTipText(row), maxLength);
		if (!text) continue;
		const id = row.threadId?.trim() || row.id?.trim() || `tip:${index}`;
		return { id, text };
	}
	return null;
}
