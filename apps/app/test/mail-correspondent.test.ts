import { describe, expect, test } from "bun:test";
import { mailCorrespondent } from "../../../packages/ui/src/lib/mail-correspondent";

describe("mail customer panel correspondent", () => {
	test("outbound mail shows the recipient instead of the mailbox owner", () => {
		expect(
			mailCorrespondent([
				{
					direction: "OUTBOUND",
					fromEmail: "owner@example.test",
					recipients: [
						{ email: "buyer@example.test", name: "Buyer", kind: "to" },
					],
				},
			]),
		).toMatchObject({ email: "buyer@example.test", name: "Buyer" });
	});
	test("inbound sender remains the correspondent after an outbound reply", () => {
		expect(
			mailCorrespondent([
				{
					direction: "OUTBOUND",
					fromEmail: "owner@example.test",
					recipients: [],
				},
				{
					direction: "INBOUND",
					fromEmail: "buyer@example.test",
					fromName: "Buyer",
					recipients: [],
				},
			]),
		).toMatchObject({ email: "buyer@example.test", name: "Buyer" });
	});
	test("missing recipients produce no invented contact", () => {
		expect(
			mailCorrespondent([
				{
					direction: "OUTBOUND",
					fromEmail: "owner@example.test",
					recipients: [],
				},
			]),
		).toBeNull();
	});
});
