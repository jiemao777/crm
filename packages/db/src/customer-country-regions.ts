import {
	type CustomerContinent,
	isCustomerContinent,
} from "./customer-continents";
import dataset from "./customer-country-regions.json";

export {
	CUSTOMER_CONTINENTS,
	type CustomerContinent,
	isCustomerContinent,
} from "./customer-continents";

const normalize = (value: string) =>
	value.normalize("NFKC").trim().toLocaleLowerCase("en");
const chinese = new Intl.DisplayNames(["zh-Hans"], { type: "region" });
const english = new Intl.DisplayNames(["en"], { type: "region" });
const codes = new Map(
	dataset.countries.flatMap((country) =>
		[country.iso2, country.iso3, country.m49].map(
			(code) => [normalize(code), country] as const,
		),
	),
);
const names = new Map<string, (typeof dataset.countries)[number] | null>();

for (const country of dataset.countries) {
	for (const alias of [
		country.english,
		country.chinese,
		chinese.of(country.iso2),
		english.of(country.iso2),
	]) {
		if (!alias) continue;
		const key = normalize(alias);
		const existing = names.get(key);
		names.set(
			key,
			existing === undefined || existing?.iso2 === country.iso2
				? country
				: null,
		);
	}
}

export function customerCountryContinent(
	countryCode?: string | null,
	countryName?: string | null,
): CustomerContinent | null {
	const byCode = countryCode ? codes.get(normalize(countryCode)) : undefined;
	const country =
		byCode ??
		(countryName
			? (names.get(normalize(countryName)) ?? codes.get(normalize(countryName)))
			: undefined);
	return country?.continent && isCustomerContinent(country.continent)
		? country.continent
		: null;
}

export function customerCountryIso2(
	countryCode?: string | null,
	countryName?: string | null,
): string | null {
	const byCode = countryCode ? codes.get(normalize(countryCode)) : undefined;
	const country =
		byCode ??
		(countryName
			? (names.get(normalize(countryName)) ?? codes.get(normalize(countryName)))
			: undefined);
	return country?.iso2 ?? null;
}

export const customerCountryRegionSource = {
	url: dataset.source,
	retrievedAt: dataset.retrievedAt,
	sha256: dataset.sourceSha256,
	count: dataset.countries.length,
};

export function customerCountryFilterValues(value: string): string[] {
	const key = normalize(value);
	const country = codes.get(key) ?? names.get(key);
	if (!country) return [value];
	return [
		...new Set(
			[
				country.iso2,
				country.iso3,
				country.m49,
				country.english,
				country.chinese,
				chinese.of(country.iso2),
				english.of(country.iso2),
			].filter((alias): alias is string => Boolean(alias)),
		),
	];
}

export function customerCountryOptions(language: "zh" | "en") {
	return dataset.countries
		.map((country) => ({
			value: country.iso2,
			label: language === "zh" ? country.chinese : country.english,
			keywords: [country.iso2, country.iso3, country.english, country.chinese],
		}))
		.sort((a, b) => a.label.localeCompare(b.label, language));
}
