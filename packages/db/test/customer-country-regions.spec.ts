import { describe, expect, it } from "bun:test";
import {
	customerCountryContinent,
	customerCountryRegionSource,
} from "../src/customer-country-regions";
import dataset from "../src/customer-country-regions.json";

describe("customer country regions", () => {
	it("matches countries observed in the OKKI region lists", () => {
		for (const [continent, countries] of Object.entries({
			ASIA: ["中国", "印度", "吉尔吉斯斯坦", "沙特阿拉伯", "约旦"],
			EUROPE: ["俄罗斯"],
			NORTH_AMERICA: ["墨西哥", "巴巴多斯", "牙买加"],
			SOUTH_AMERICA: ["智利", "委内瑞拉"],
			AFRICA: ["埃及", "尼日利亚"],
		}))
			for (const country of countries)
				expect(customerCountryContinent(null, country)).toBe(continent);
	});
	it("supports source names, display names, ISO and M49 codes", () => {
		expect(customerCountryContinent(" RUS ")).toBe("EUROPE");
		expect(customerCountryContinent("643")).toBe("EUROPE");
		expect(customerCountryContinent(null, "俄罗斯联邦")).toBe("EUROPE");
		expect(customerCountryContinent(null, " United States ")).toBe(
			"NORTH_AMERICA",
		);
		expect(customerCountryContinent(null, "AU")).toBe("OCEANIA");
	});
	it("prioritizes recognized codes and preserves unassigned or unknown values", () => {
		expect(customerCountryContinent("US", "中国")).toBe("NORTH_AMERICA");
		expect(customerCountryContinent("not-a-code", "中国")).toBe("ASIA");
		expect(customerCountryContinent("AQ", "印度")).toBeNull();
		expect(customerCountryContinent(null, "not a country")).toBeNull();
		expect(customerCountryContinent()).toBeNull();
	});
	it("retains the complete extracted source and valid unique identifiers", () => {
		expect(customerCountryRegionSource.count).toBe(248);
		expect(new Set(dataset.countries.map((country) => country.iso2)).size).toBe(
			248,
		);
		for (const country of dataset.countries) {
			expect(country.iso2).toMatch(/^[A-Z]{2}$/);
			expect(country.iso3).toMatch(/^[A-Z]{3}$/);
			expect(country.m49).toMatch(/^\d{3}$/);
			expect(country.english.length).toBeGreaterThan(0);
			expect(country.chinese.length).toBeGreaterThan(0);
		}
	});
});
