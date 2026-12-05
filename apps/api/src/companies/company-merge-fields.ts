export const COMPANY_MERGE_FIELDS = [
	"createdAt",
	"shortName",
	"address",
	"mainProductCategoryIds",
	"businessTypeId",
	"customerStageId",
	"domain",
	"website",
	"description",
	"industry",
	"subIndustry",
	"city",
	"stateCode",
	"country",
	"countryCode",
	"phone",
	"fax",
	"email",
	"linkedinUrl",
	"twitterUrl",
	"githubUrl",
	"pricingUrl",
	"careersUrl",
	"customerLevel",
	"leadSource",
	"productInterest",
	"targetMarkets",
	"language",
	"timezone",
	"logoUrl",
	"logoDarkUrl",
	"iconUrl",
	"iconDarkUrl",
	"iconTone",
	"brandColor",
] as const;

export type CompanyMergeField = (typeof COMPANY_MERGE_FIELDS)[number];

export type CompanyMergeChoices = {
	fields?: { field: CompanyMergeField; source: "KEEP" | "MERGE" }[];
	expected?: { keepUpdatedAt: Date; mergeUpdatedAt: Date };
	addFollowersToPoolGroup?: boolean;
};
