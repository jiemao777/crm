import type { CustomerAnnualPurchaseBand } from "./customer-fields";
import { CUSTOMER_ANNUAL_PURCHASE_BANDS } from "./customer-fields";

export function isCustomerAnnualPurchaseBand(
	value: string,
): value is CustomerAnnualPurchaseBand {
	return CUSTOMER_ANNUAL_PURCHASE_BANDS.some((band) => band === value);
}

export function customerAnnualPurchaseOptions(
	language: "zh" | "zh-Hant" | "en",
) {
	const labels = {
		NONE: { zh: "无采购额", "zh-Hant": "無採購額", en: "No purchases" },
		USD_0_TO_1K: { zh: "0~1千美元", "zh-Hant": "0~1千美元", en: "USD 0–1,000" },
		USD_1K_TO_5K: {
			zh: "1千～5千美元",
			"zh-Hant": "1千～5千美元",
			en: "USD 1,000–5,000",
		},
		USD_5K_TO_10K: {
			zh: "5千～1万美元",
			"zh-Hant": "5千～1萬美元",
			en: "USD 5,000–10,000",
		},
		USD_10K_TO_30K: {
			zh: "1万～3万美元",
			"zh-Hant": "1萬～3萬美元",
			en: "USD 10,000–30,000",
		},
		USD_30K_TO_50K: {
			zh: "3万～5万美元",
			"zh-Hant": "3萬～5萬美元",
			en: "USD 30,000–50,000",
		},
		USD_50K_TO_100K: {
			zh: "5万～10万美元",
			"zh-Hant": "5萬～10萬美元",
			en: "USD 50,000–100,000",
		},
		USD_100K_TO_300K: {
			zh: "10万～30万美元",
			"zh-Hant": "10萬～30萬美元",
			en: "USD 100,000–300,000",
		},
		USD_300K_TO_500K: {
			zh: "30万～50万美元",
			"zh-Hant": "30萬～50萬美元",
			en: "USD 300,000–500,000",
		},
		USD_500K_TO_1M: {
			zh: "50万～100万美元",
			"zh-Hant": "50萬～100萬美元",
			en: "USD 500,000–1,000,000",
		},
		USD_1M_TO_5M: {
			zh: "100万～500万美元",
			"zh-Hant": "100萬～500萬美元",
			en: "USD 1,000,000–5,000,000",
		},
		USD_OVER_5M: {
			zh: "500万美元以上",
			"zh-Hant": "500萬美元以上",
			en: "Over USD 5,000,000",
		},
	};
	return CUSTOMER_ANNUAL_PURCHASE_BANDS.map((value) => ({
		value,
		label: labels[value][language],
	}));
}

export const CUSTOMER_PURCHASE_INTENTS = [
	"UNKNOWN",
	"LOW",
	"MEDIUM",
	"HIGH",
] as const;
export type CustomerPurchaseIntent = (typeof CUSTOMER_PURCHASE_INTENTS)[number];

export function isCustomerPurchaseIntent(
	value: string,
): value is CustomerPurchaseIntent {
	return CUSTOMER_PURCHASE_INTENTS.some((intent) => intent === value);
}

export function customerPurchaseIntentOptions(
	language: "zh" | "zh-Hant" | "en",
) {
	const labels = {
		UNKNOWN: { zh: "未知", "zh-Hant": "未知", en: "Unknown" },
		LOW: { zh: "低", "zh-Hant": "低", en: "Low" },
		MEDIUM: { zh: "中", "zh-Hant": "中", en: "Medium" },
		HIGH: { zh: "高", "zh-Hant": "高", en: "High" },
	};
	return CUSTOMER_PURCHASE_INTENTS.map((value) => ({
		value,
		label: labels[value][language],
	}));
}
