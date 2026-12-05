import type { TranslationKey } from "@/lib/i18n";

export const CUSTOMER_TYPE_KEYS = {
	LEAD: "company.type.lead",
	BUYER: "company.type.buyer",
	DISTRIBUTOR: "company.type.distributor",
	AGENT: "company.type.agent",
	CUSTOMER: "company.type.customer",
} as const satisfies Record<string, TranslationKey>;

export type CustomerTypeValue = keyof typeof CUSTOMER_TYPE_KEYS;

export function customerTypeOptions(t: (key: TranslationKey) => string) {
	return (Object.keys(CUSTOMER_TYPE_KEYS) as CustomerTypeValue[]).map(
		(value) => ({ value, label: t(CUSTOMER_TYPE_KEYS[value]) }),
	);
}
