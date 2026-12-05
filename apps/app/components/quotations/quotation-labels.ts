export const quotationSourceLabels = {
	CRM: "系统报价",
	EXCEL: "Excel",
	WORD: "Word",
	EMAIL_TEXT: "邮件正文",
} as const;

export const statusLabels: Record<string, string> = {
	EXPIRED: "已过期",
	RATE_CHANGED: "汇率已变动",
	OK: "有效",
};
export function sourceLabel(location: unknown) {
	if (!location || typeof location !== "object") return "—";
	if ("sheetName" in location && "rowIndex" in location)
		return `${location.sheetName} · 第 ${location.rowIndex} 行`;
	if ("tableIndex" in location && "rowIndex" in location)
		return `表 ${location.tableIndex} · 第 ${location.rowIndex} 行`;
	return "excerpt" in location ? String(location.excerpt) : "—";
}
