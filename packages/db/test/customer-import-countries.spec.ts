import { expect, test } from "bun:test";
import {
	customerImportCountrySource,
	resolveCustomerImportCountry,
} from "../src/customer-import-countries";
import dataset from "../src/customer-import-countries.json";

test("all public OKKI template country aliases retain the source identities", () => {
	expect(customerImportCountrySource.count).toBe(250);
	expect(new Set(dataset.countries.map((country) => country.iso2)).size).toBe(
		250,
	);
	for (const country of dataset.countries) {
		for (const alias of [
			country.chinese,
			country.english,
			country.iso2,
			country.iso3,
		]) {
			if (alias === "Congo") {
				expect(resolveCustomerImportCountry(alias)).toBeNull();
				continue;
			}
			expect(resolveCustomerImportCountry(` ${alias} `)?.iso2).toBe(
				country.iso2,
			);
			expect(resolveCustomerImportCountry(alias.toLowerCase())?.iso3).toBe(
				country.iso3,
			);
		}
	}
	expect(resolveCustomerImportCountry("ＵＳＡ")?.iso2).toBe("US");
	expect(resolveCustomerImportCountry("XKS")?.iso2).toBe("XK");
	expect(resolveCustomerImportCountry("TWN")?.iso2).toBe("TW");
	expect(resolveCustomerImportCountry("Unknown fixture")).toBeNull();
	expect(resolveCustomerImportCountry(" ")).toBeUndefined();
});
