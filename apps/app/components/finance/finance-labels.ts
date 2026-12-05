export const paymentRequestStatusLabels = {
	DRAFT: "草稿",
	PENDING_APPROVAL: "待审批",
	APPROVED: "已批准",
	REJECTED: "已驳回",
	PAID: "已付清",
	CANCELLED: "已取消",
	HISTORICAL: "孚盟历史",
} as const;

export const paymentRequestKindLabels = {
	PREPAYMENT: "预付款",
	INVOICE: "采购发票",
	BALANCE: "尾款",
	OTHER: "其他",
} as const;

export const paymentRequestActionLabels = {
	submit: "提交审批",
	approve: "批准",
	reject: "驳回",
	reopen: "退回草稿",
	cancel: "取消请款",
	pay: "登记付款",
} as const;

export const purchaseStatusLabels: Record<string, string> = {
	APPROVED: "已批准",
	ORDERED: "已下单",
	IN_TRANSIT: "运输中",
	DELIVERED: "已到货",
	COMPLETED: "已完成",
};

export type PaymentRequestStatus = keyof typeof paymentRequestStatusLabels;
export type PaymentRequestKind = keyof typeof paymentRequestKindLabels;

export const currencyNames: Record<string, string> = {
	USD: "美元",
	CNY: "人民币",
	EUR: "欧元",
	JPY: "日元",
	GBP: "英镑",
	HKD: "港币",
	TWD: "新台币",
	AUD: "澳元",
	CAD: "加元",
	SGD: "新加坡元",
	KRW: "韩元",
	THB: "泰铢",
	MYR: "马来西亚林吉特",
	VND: "越南盾",
	AED: "迪拉姆",
	RUB: "卢布",
	BRL: "雷亚尔",
	MXN: "墨西哥比索",
};

export const currencyChoices = Object.keys(currencyNames);

export function currencyLabel(code: string) {
	const name = currencyNames[code];
	return name ? `${name} (${code})` : code;
}
