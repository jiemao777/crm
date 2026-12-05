import { describe, expect, it } from "bun:test";
import { simpleParser } from "mailparser";
import {
	compileProviderDraft,
	readProviderDraft,
} from "../src/google/provider-draft-content";
import { compileMail, MAX_ENCODED_MESSAGE_BYTES } from "../src/zoho/mail-mime";

const message = {
	from: "sender@example.test",
	to: "buyer@example.test",
	cc: "cc@example.test",
	bcc: "blind@example.test",
	subject: "中文附件报价",
	text: "报价正文\n第二行",
	messageId: "<fixture-mime@example.test>",
	date: new Date("2026-10-04T12:00:00Z"),
};

describe("encoded SMTP payload", () => {
	it("round trips real 20 MiB binary attachments without exposing Bcc in headers", async () => {
		const content = Buffer.alloc(10 * 1024 * 1024);
		for (let i = 0; i < content.length; i++) content[i] = i % 251;
		const compiled = await compileMail({
			...message,
			attachments: [
				{ filename: "报价资料.bin", content },
				{ filename: "second.bin", content },
			],
		});
		expect(compiled.raw.length).toBeLessThan(MAX_ENCODED_MESSAGE_BYTES);
		const parsed = await simpleParser(compiled.raw);
		expect(parsed.messageId).toBe(message.messageId);
		expect(parsed.subject).toBe(message.subject);
		expect(parsed.text?.trim()).toBe(message.text);
		expect(parsed.headers.has("bcc")).toBe(false);
		expect(parsed.attachments).toHaveLength(2);
		expect(parsed.attachments[0]?.filename).toBe("报价资料.bin");
		for (const file of parsed.attachments)
			expect(file.content.equals(content)).toBe(true);
	});

	it("encodes urgent priority and preserves it through provider draft MIME", async () => {
		const urgent = await compileMail({ ...message, priority: "high" });
		const normal = await compileMail(message);
		expect(urgent.raw.toString()).toMatch(/^X-Priority: 1 /im);
		expect(urgent.raw.toString()).toMatch(/^Importance: High/im);
		expect(normal.raw.toString()).not.toMatch(/^X-Priority:/im);

		const provider = await compileProviderDraft(
			{
				to: [{ email: message.to }],
				cc: [],
				bcc: [],
				subject: message.subject,
				body: message.text,
				bodyHtml: null,
				inReplyTo: null,
				references: null,
				urgent: true,
				attachments: [],
			},
			message.from,
			"draft-fixture@example.test",
			"test-version",
		);
		expect((await readProviderDraft(provider)).urgent).toBe(true);
	});

	it("rejects encoded overhead above the transport limit before submission", async () => {
		await expect(
			compileMail({
				...message,
				attachments: [
					{
						filename: "too-large.bin",
						content: Buffer.alloc(22 * 1024 * 1024),
					},
				],
			}),
		).rejects.toMatchObject({ outcome: "rejected" });
	});

	it("does not read attachment files or fetch external URLs", async () => {
		for (const path of [
			"file:///private-mail-fixture.bin",
			"https://never-fetch.example.test/fixture.bin",
		]) {
			await expect(
				compileMail({
					...message,
					attachments: [{ filename: "external.bin", path }],
				}),
			).rejects.toThrow();
		}
	});
});
