export const CUSTOMER_ANNUAL_PURCHASE_BANDS = [
	"NONE",
	"USD_0_TO_1K",
	"USD_1K_TO_5K",
	"USD_5K_TO_10K",
	"USD_10K_TO_30K",
	"USD_30K_TO_50K",
	"USD_50K_TO_100K",
	"USD_100K_TO_300K",
	"USD_300K_TO_500K",
	"USD_500K_TO_1M",
	"USD_1M_TO_5M",
	"USD_OVER_5M",
] as const;
export type CustomerAnnualPurchaseBand =
	(typeof CUSTOMER_ANNUAL_PURCHASE_BANDS)[number];

export const CUSTOMER_STAGE_COLORS = [
	"#000000",
	"#bc5959",
	"#d87538",
	"#209890",
	"#4b679d",
	"#595dbe",
	"#333333",
	"#e43e3e",
	"#eb9955",
	"#61bc81",
	"#5d89e9",
	"#8d54bd",
	"#7b8291",
	"#ee7b7b",
	"#e2ad28",
	"#80c463",
	"#4aa8eb",
	"#acacac",
] as const;
export type CustomerStageColor = (typeof CUSTOMER_STAGE_COLORS)[number];
