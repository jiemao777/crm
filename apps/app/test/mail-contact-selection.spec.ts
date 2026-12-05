import { describe, expect, it } from "bun:test";
import {
	applyContactSelection,
	uniqueMailRecipients,
} from "../lib/mail-contact-selection";

describe("contact picker recipient safety", () => {
	it("keeps quoted names literal and deduplicates addresses case-insensitively", () => {
		expect(
			uniqueMailRecipients([
				{ name: 'Doe, "Jane"', email: "Jane@Example.com" },
				{ name: "duplicate", email: "jane@example.com" },
				{ name: "invalid", email: "missing-at-sign" },
			]),
		).toEqual([{ name: 'Doe, "Jane"', email: "jane@example.com" }]);
	});
	it("preserves pending typed addresses when saving a picker selection", () => {
		expect(
			applyContactSelection(
				[{ name: "Selected", email: "picked@example.com" }],
				'"Typed, Person" <typed@example.com>',
			),
		).toEqual({
			ok: true,
			recipients: [
				{ name: "Selected", email: "picked@example.com" },
				{ name: "Typed, Person", email: "typed@example.com" },
			],
		});
	});
	it("rejects invalid pending input without changing the selected list", () => {
		const selected = [{ name: null, email: "picked@example.com" }];
		expect(applyContactSelection(selected, "unfinished-address")).toEqual({
			ok: false,
			reason: "invalid",
		});
		expect(selected).toEqual([{ name: null, email: "picked@example.com" }]);
	});
	it("checks the final limit after merging pending input and deduplicating", () => {
		const selected = Array.from({ length: 100 }, (_, index) => ({
			name: null,
			email: `person${index}@example.com`,
		}));
		expect(applyContactSelection(selected, "person0@example.com").ok).toBe(
			true,
		);
		expect(applyContactSelection(selected, "another@example.com")).toEqual({
			ok: false,
			reason: "limit",
		});
	});
});
