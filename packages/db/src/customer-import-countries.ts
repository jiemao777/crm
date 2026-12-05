import dataset from "./customer-import-countries.json";

const normalize = (value: string) =>
	value.normalize("NFKC").trim().toLocaleLowerCase("en");
const aliases = new Map<string, (typeof dataset.countries)[number] | null>();
for (const country of dataset.countries) {
	for (const value of [
		country.chinese,
		country.english,
		country.iso2,
		country.iso3,
	]) {
		const key = normalize(value);
		const existing = aliases.get(key);
		aliases.set(
			key,
			existing === undefined || existing?.iso2 === country.iso2
				? country
				: null,
		);
	}
}

export function resolveCustomerImportCountry(value: string | null | undefined) {
	if (!value?.trim()) return undefined;
	return aliases.get(normalize(value)) ?? null;
}

export const customerImportCountrySource = {
	url: dataset.source,
	sha256: dataset.sha256,
	sheet: dataset.sheet,
	count: dataset.countries.length,
};

export const customerImportCountries = dataset.countries;
