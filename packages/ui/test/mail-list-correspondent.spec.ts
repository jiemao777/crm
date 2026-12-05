import { describe, expect, it } from "bun:test";
import {
	mailListCorrespondent,
	mailListCorrespondentParts,
} from "../src/lib/mail-list-correspondent";

describe("mailListCorrespondent", () => {
	it("shows the inbound name and address without changing business text", () => {
		expect(
			mailListCorrespondent(
				{
					direction: "INBOUND",
					fromName: "  客户 A  ",
					fromEmail: "A@example.com",
					recipients: [],
				},
				"Unknown",
				", ",
			),
		).toBe("客户 A <A@example.com>");
	});
	it("keeps every outbound recipient and omits duplicate name/address labels", () => {
		expect(
			mailListCorrespondent(
				{
					direction: "OUTBOUND",
					fromEmail: "me@example.com",
					recipients: [
						{ name: "A", email: "a@example.com" },
						{ name: "B@EXAMPLE.COM", email: "b@example.com" },
					],
				},
				"Unknown",
				"、",
			),
		).toBe("A <a@example.com>、b@example.com");
	});
	it("splits a readable name from its address for hierarchy", () => {
		expect(
			mailListCorrespondentParts(
				{
					direction: "INBOUND",
					fromName: " 客户 A ",
					fromEmail: "A@example.com",
					recipients: [],
				},
				"Unknown",
				", ",
			),
		).toEqual({ correspondent: "客户 A", address: "A@example.com" });
		expect(
			mailListCorrespondentParts(
				{
					direction: "INBOUND",
					fromName: "a@example.com",
					fromEmail: "A@example.com",
					recipients: [],
				},
				"Unknown",
				", ",
			),
		).toEqual({ correspondent: "A@example.com" });
		expect(
			mailListCorrespondentParts(
				{
					direction: "INBOUND",
					fromName: null,
					fromEmail: "a@example.com",
					recipients: [],
				},
				"Unknown",
				", ",
			),
		).toEqual({ correspondent: "a@example.com" });
	});
	it("keeps outbound recipients joined and unsplittable", () => {
		expect(
			mailListCorrespondentParts(
				{
					direction: "OUTBOUND",
					fromEmail: "me@example.com",
					recipients: [
						{ name: "A", email: "a@example.com" },
						{ name: null, email: "b@example.com" },
					],
				},
				"Unknown",
				"、",
			),
		).toEqual({ correspondent: "A <a@example.com>、b@example.com" });
	});
	it("falls back safely for absent messages and empty recipient lists", () => {
		expect(mailListCorrespondent(null, "Unknown", ", ")).toBe("Unknown");
		expect(
			mailListCorrespondent(
				{ direction: "OUTBOUND", fromEmail: "me@example.com", recipients: [] },
				"Unknown",
				", ",
			),
		).toBe("me@example.com");
	});
});
