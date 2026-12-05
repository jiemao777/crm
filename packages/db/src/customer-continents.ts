export const CUSTOMER_CONTINENTS = [
	"ASIA",
	"EUROPE",
	"NORTH_AMERICA",
	"SOUTH_AMERICA",
	"AFRICA",
	"OCEANIA",
] as const;
export type CustomerContinent = (typeof CUSTOMER_CONTINENTS)[number];

export function isCustomerContinent(value: string): value is CustomerContinent {
	return CUSTOMER_CONTINENTS.some((continent) => continent === value);
}

export const CUSTOMER_CONTINENT_LABELS = {
	ASIA: { zh: "亚洲", en: "Asia" },
	EUROPE: { zh: "欧洲", en: "Europe" },
	NORTH_AMERICA: { zh: "北美洲", en: "North America" },
	SOUTH_AMERICA: { zh: "南美洲", en: "South America" },
	AFRICA: { zh: "非洲", en: "Africa" },
	OCEANIA: { zh: "大洋洲", en: "Oceania" },
} satisfies Record<CustomerContinent, { zh: string; en: string }>;
