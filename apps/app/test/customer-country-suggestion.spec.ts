import { expect, test } from "bun:test";
import { suggestCustomerCountry } from "../lib/customer-country-suggestion";

test("uses country-code domains and valid international phone numbers", () => {
	expect(suggestCustomerCountry("manufacturer.co.uk", "", [])).toBe("英国");
	expect(
		suggestCustomerCountry(null, "", [
			{ email: "buyer@factory.de", phone: "" },
		]),
	).toBe("德国");
	expect(
		suggestCustomerCountry("manufacturer.com", "0086 10 8888 8888", []),
	).toBe("中国");
	expect(
		suggestCustomerCountry(null, "", [{ email: "", phone: "+1 416 967 1111" }]),
	).toBe("加拿大");
});

test("leaves generic and conflicting indicators for manual selection", () => {
	expect(suggestCustomerCountry("manufacturer.ai", "555 1111", [])).toBe("");
	expect(
		suggestCustomerCountry("manufacturer.de", "+44 20 7946 0958", []),
	).toBe("");
	expect(suggestCustomerCountry(null, "+1", [])).toBe("");
});
