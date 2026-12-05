import { expect, test } from "bun:test";
import {
	customerTimeZone,
	SINGLE_TIME_ZONE_COUNTRIES,
} from "../src/customer-time-zone";

test("a saved time zone wins and single-zone countries are inferred", () => {
	expect(
		customerTimeZone({ timezone: "Asia/Tokyo", countryCode: "CN" }),
	).toEqual({ timeZone: "Asia/Tokyo", inferred: false });
	expect(customerTimeZone({ countryCode: "cn" })).toEqual({
		timeZone: "Asia/Shanghai",
		inferred: true,
	});
	expect(customerTimeZone({ country: "马来西亚" })).toEqual({
		timeZone: "Asia/Kuala_Lumpur",
		inferred: true,
	});
	expect(customerTimeZone({ country: "Germany" })?.timeZone).toBe(
		"Europe/Berlin",
	);
	for (const country of ["US", "MX", "BR", "RU", "AU", "CA", "ID", "ES"])
		expect(customerTimeZone({ countryCode: country })).toBeNull();
	expect(customerTimeZone({})).toBeNull();
	expect(customerTimeZone({ country: "Atlantis" })).toBeNull();
});

test("every inferred zone is a valid IANA zone", () => {
	for (const zone of Object.values(SINGLE_TIME_ZONE_COUNTRIES))
		expect(
			() => new Intl.DateTimeFormat("en-US", { timeZone: zone }),
		).not.toThrow();
});
