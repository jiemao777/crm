import { describe, expect, it } from "bun:test";
import { BadRequestException } from "@nestjs/common";
import { assertOrdinaryMailRecipients } from "../src/google/email-draft.service";
import {
	initialComposeMessageInput,
	MailComposeService,
	startComposeInput,
} from "../src/google/mail-compose.service";

describe("atomic new compose message input", () => {
	it("preserves old compose payload defaults and accepts explicit new message fields", () => {
		for (const mode of ["NEW", "REPLY", "REPLY_ALL", "FORWARD"] as const) {
			const result = startComposeInput.parse({ mode });
			expect(result.mode).toBe(mode);
			expect(result.omitAttachmentIds).toEqual([]);
			expect(result.initialMessage).toBeUndefined();
		}
		expect(
			startComposeInput.parse({
				mode: "NEW",
				initialMessage: {
					to: [{ email: " buyer@example.test ", name: " Buyer " }],
					subject: "Quotation",
					body: "Quote\n<literal>",
				},
			}).initialMessage,
		).toEqual({
			to: [{ email: "buyer@example.test", name: "Buyer" }],
			subject: "Quotation",
			body: "Quote\n<literal>",
		});
	});
	it("distinguishes explicit empty seed fields from an absent initial message", () => {
		expect(initialComposeMessageInput.parse({})).toEqual({
			to: [],
			subject: "",
			body: "",
		});
		expect(
			startComposeInput.parse({ mode: "NEW", initialMessage: {} })
				.initialMessage,
		).toEqual({ to: [], subject: "", body: "" });
	});
	it("rejects initial content for replies and forwards", () => {
		for (const mode of ["REPLY", "REPLY_ALL", "FORWARD"] as const) {
			const result = startComposeInput.safeParse({
				mode,
				messageId: "original",
				initialMessage: {},
			});
			expect(result.success).toBe(false);
			if (!result.success)
				expect(result.error.issues[0]?.path).toEqual(["initialMessage"]);
		}
	});
	it("uses existing recipient, subject and body limits", () => {
		const address = { email: "buyer@example.test" };
		expect(
			initialComposeMessageInput.safeParse({
				to: Array.from({ length: 100 }, () => address),
				subject: "s".repeat(998),
				body: "b".repeat(200_000),
			}).success,
		).toBe(true);
		for (const input of [
			{ to: [{ email: "invalid" }] },
			{ subject: "s".repeat(999) },
			{ body: "b".repeat(200_001) },
			{ to: [{ ...address, name: "n".repeat(201) }] },
		])
			expect(initialComposeMessageInput.safeParse(input).success).toBe(false);
		const many = Array.from({ length: 101 }, () => address);
		expect(initialComposeMessageInput.safeParse({ to: many }).success).toBe(
			true,
		);
		expect(() =>
			assertOrdinaryMailRecipients({
				to: many.slice(0, 50),
				cc: many.slice(50, 100),
				bcc: [],
			}),
		).not.toThrow();
		expect(() =>
			assertOrdinaryMailRecipients({
				to: many.slice(0, 50),
				cc: many.slice(50, 100),
				bcc: [address],
			}),
		).toThrow("up to 100 addresses combined");
	});
	it("allows personal self recipients and strips unsupported seeded recipient groups", () => {
		expect(
			initialComposeMessageInput.parse({
				to: [{ email: "owner@example.test", name: null }],
				cc: [{ email: "other@example.test" }],
				bcc: [{ email: "hidden@example.test" }],
				trackingRequested: false,
			}),
		).toEqual({
			to: [{ email: "owner@example.test", name: null }],
			subject: "",
			body: "",
		});
	});
	it("validates direct service calls before touching a database or creating a draft", async () => {
		const service = new MailComposeService(
			{} as never,
			{} as never,
			{} as never,
			{} as never,
		);
		await expect(
			service.start(
				{
					mode: "REPLY",
					omitAttachmentIds: [],
					initialMessage: { to: [], subject: "Seed", body: "Seed" },
				},
				"synthetic-actor",
			),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			service.start(
				{
					mode: "NEW",
					omitAttachmentIds: [],
					initialMessage: {
						to: [{ email: "invalid" }],
						subject: "Seed",
						body: "Seed",
					},
				},
				"synthetic-actor",
			),
		).rejects.toBeInstanceOf(BadRequestException);
	});
});
