export const CUSTOMER_VIEWS = [
	"all",
	"poolSoon",
	"FOLLOW_UP",
	"NEGOTIATING",
	"PROFILE_CHANGED",
	"DORMANT",
	"QUOTE",
	"BLOCKED",
	"HIGH",
	"MEDIUM",
	"LOW",
	"NONE",
] as const;
export type CustomerView = (typeof CUSTOMER_VIEWS)[number];
export const customerView = (value: string): CustomerView =>
	CUSTOMER_VIEWS.find((item) => item === value) ?? "all";
export const monitorLabels: Record<CustomerView, [string, string]> = {
	all: ["全部客户", "All customers"],
	poolSoon: ["7天内移入公海客户", "Due to enter public pool in 7 days"],
	FOLLOW_UP: ["重点待跟进", "Priority follow-ups"],
	NEGOTIATING: ["谈单中客户", "In negotiation"],
	PROFILE_CHANGED: ["客户资料有更新", "Updated customer profiles"],
	DORMANT: ["沉睡客户盘活", "Dormant customer reactivation"],
	QUOTE: ["询报价跟进", "Quotation follow-ups"],
	BLOCKED: ["有谈单卡点", "Negotiation blockers"],
	HIGH: ["高优推荐", "High priority"],
	MEDIUM: ["中阶优选", "Medium priority"],
	LOW: ["低优维系", "Low priority"],
	NONE: ["无需盘活", "No reactivation needed"],
};
