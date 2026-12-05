import countries from "./customer-matching-countries.json";
import products from "./customer-matching-products.json";
import sizeSearch from "./customer-matching-size-search.json";

export const customerMatchingTypes = [
	"分销商",
	"批发商",
	"出口商",
	"其他",
	"采购办事处",
	"进口商",
	"原材料供应商",
	"个人消费者",
	"零售商",
	"贸易商",
	"采购咨询公司",
	"渠道商",
	"代理商",
	"生产商",
	"加盟商",
	"代销商",
	"机构/团体消费者",
	"工程商",
] as const;

export const customerMatchingSizes = [
	{ value: "under-59", label: "少于59人" },
	{ value: "60-149", label: "60-149人" },
	{ value: "150-499", label: "150-499人" },
	{ value: "500-999", label: "500-999人" },
	{ value: "1000-4999", label: "1000-4999人" },
	{ value: "5000-plus", label: "5000人以上" },
] as const;

const sizeSearchTerms: Record<
	(typeof customerMatchingSizes)[number]["value"],
	string[]
> = sizeSearch.terms;

export function customerMatchingCatalog() {
	return {
		COUNTRY: countries.nodes,
		PRODUCT: products.nodes,
		CUSTOMER_TYPE: customerMatchingTypes.map((label) => ({
			value: label,
			label,
			keywords: [label],
			parentId: null,
		})),
		COMPANY_SIZE: customerMatchingSizes.map((size) => ({
			...size,
			keywords: [size.label],
			searchTerms: sizeSearchTerms[size.value],
			parentId: null,
		})),
	};
}
