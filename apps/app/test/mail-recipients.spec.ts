import { describe, expect, it } from "bun:test";
import { parseRecipientInput } from "../lib/mail-recipients";

describe("pending mail recipient input", () => {
	it("preserves commas and escaped quotes within display names", () => {
		expect(
			parseRecipientInput(
				'"Chen, Eric" <ERIC@example.test>; "Buyer \\"North\\"" <buyer@example.test>',
			),
		).toEqual({
			addresses: [
				{ email: "eric@example.test", name: "Chen, Eric" },
				{ email: "buyer@example.test", name: 'Buyer "North"' },
			],
			invalid: [],
		});
	});
	it("keeps invalid entries visible instead of dropping them beside valid recipients", () => {
		expect(
			parseRecipientInput(
				"buyer@example.test; bad-address; another@example.test",
			),
		).toEqual({
			addresses: [
				{ email: "buyer@example.test", name: null },
				{ email: "another@example.test", name: null },
			],
			invalid: ["bad-address"],
		});
	});
	it("rejects unfinished quoted input", () => {
		const value = '"Unfinished <buyer@example.test>';
		expect(parseRecipientInput(value)).toEqual({
			addresses: [],
			invalid: [value],
		});
	});
	it("deduplicates case insensitive addresses and accepts pasted newline lists", () => {
		expect(
			parseRecipientInput(
				"BUYER@example.test\nbuyer@example.test\nsecond@example.test",
			).addresses.map((a) => a.email),
		).toEqual(["buyer@example.test", "second@example.test"]);
	});
});
