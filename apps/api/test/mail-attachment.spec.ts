import { describe, expect, it, mock } from "bun:test";
import { UnauthorizedException } from "@nestjs/common";
import type { Response } from "express";
import type { ConversationService } from "../src/google/conversation.service";
import { MailAttachmentController } from "../src/google/mail-attachment.controller";

function harness(
	overrides: Partial<{
		filename: string;
		mimeType: string;
		size: number;
		content: Buffer | null;
	}> = {},
) {
	const content = Buffer.from("image-content");
	const read = mock(async () => ({
		filename: "photo.jpeg",
		mimeType: "image/jpeg",
		size: content.length,
		content,
		...overrides,
	}));
	const service = { attachmentContent: read } as unknown as ConversationService;
	const draftRead = mock(async () => ({
		filename: "notes.txt",
		mimeType: "text/plain",
		size: content.length,
		content,
		...overrides,
	}));
	const controller = new MailAttachmentController(
		service,
		{
			attemptAttachment: read,
			inlineAsset: read,
			attachmentContent: draftRead,
		} as never,
		{ assert: async () => {} } as never,
		{} as never,
	);
	const headers = new Map<string, string>();
	const send = mock(() => {});
	const response = {
		setHeader: (name: string, value: string) => headers.set(name, value),
		send,
	} as unknown as Response;
	return {
		controller,
		read,
		draftRead,
		headers,
		send,
		response,
		content,
	};
}

describe("mail attachment access", () => {
	it.each(["text/html", "image/svg+xml"])(
		"never previews active %s content on the application origin",
		async (mimeType) => {
			const test = harness({ mimeType });
			const session = { user: { id: "member" } } as NonNullable<
				Parameters<MailAttachmentController["download"]>[2]
			>;
			await test.controller.download("attachment", "1", session, test.response);
			expect(test.headers.get("Content-Disposition")).toStartWith(
				"attachment;",
			);
			expect(test.headers.get("X-Content-Type-Options")).toBe("nosniff");
			expect(test.headers.get("Content-Security-Policy")).toContain("sandbox");
		},
	);

	it("refuses missing or incomplete attachment bytes", async () => {
		for (const overrides of [{ content: null }, { size: 999 }]) {
			const test = harness(overrides);
			const session = { user: { id: "member" } } as NonNullable<
				Parameters<MailAttachmentController["download"]>[2]
			>;
			await expect(
				test.controller.download("attachment", "1", session, test.response),
			).rejects.toThrow("incomplete");
			expect(test.send).not.toHaveBeenCalled();
		}
	});

	it("passes the owner and immutable snapshot identifiers to the private download service", async () => {
		const test = harness();
		await expect(
			test.controller.attemptDownload(
				"attempt",
				"attachment",
				null,
				test.response,
			),
		).rejects.toBeInstanceOf(UnauthorizedException);
		expect(test.read).not.toHaveBeenCalled();
		const session = { user: { id: "member" } } as NonNullable<
			Parameters<MailAttachmentController["download"]>[2]
		>;
		await test.controller.attemptDownload(
			"attempt",
			"attachment",
			session,
			test.response,
		);
		expect(test.read).toHaveBeenCalledWith("attempt", "attachment", "member");
		expect(test.headers.get("Cache-Control")).toBe("private, no-store");
		expect(test.headers.get("Content-Disposition")).toStartWith("attachment;");
	});
	it("rejects anonymous requests before reading attachment content", async () => {
		const test = harness();
		await expect(
			test.controller.download("attachment", "1", null, test.response),
		).rejects.toBeInstanceOf(UnauthorizedException);
		expect(test.read).not.toHaveBeenCalled();
	});

	it("serves an authenticated image preview with the caller identity", async () => {
		const test = harness();
		const session = { user: { id: "member" } } as NonNullable<
			Parameters<MailAttachmentController["download"]>[2]
		>;
		await test.controller.download("attachment", "1", session, test.response);
		expect(test.read).toHaveBeenCalledWith("attachment", "member", true);
		expect(test.headers.get("Content-Type")).toBe("image/jpeg");
		expect(test.headers.get("Content-Disposition")).toStartWith("inline;");
		expect(test.send).toHaveBeenCalledWith(test.content);
	});

	it("rejects anonymous draft attachment previews before reading content", async () => {
		const test = harness();
		await expect(
			test.controller.draftAttachment(
				"draft",
				"attachment",
				"1",
				null,
				test.response,
			),
		).rejects.toBeInstanceOf(UnauthorizedException);
		expect(test.draftRead).not.toHaveBeenCalled();
	});

	it("serves a text draft attachment preview with the caller identity", async () => {
		const test = harness();
		const session = { user: { id: "member" } } as NonNullable<
			Parameters<MailAttachmentController["download"]>[2]
		>;
		await test.controller.draftAttachment(
			"draft",
			"attachment",
			"1",
			session,
			test.response,
		);
		expect(test.draftRead).toHaveBeenCalledWith(
			"draft",
			"attachment",
			"member",
			true,
		);
		expect(test.headers.get("Content-Type")).toBe("text/plain");
		expect(test.headers.get("Content-Disposition")).toStartWith("inline;");
		expect(test.headers.get("Cache-Control")).toBe("private, no-store");
		expect(test.send).toHaveBeenCalledWith(test.content);
	});

	it("keeps unsupported draft attachment previews as downloads", async () => {
		const test = harness({ mimeType: "application/zip" });
		const session = { user: { id: "member" } } as NonNullable<
			Parameters<MailAttachmentController["download"]>[2]
		>;
		await test.controller.draftAttachment(
			"draft",
			"attachment",
			"1",
			session,
			test.response,
		);
		expect(test.headers.get("Content-Disposition")).toStartWith("attachment;");
	});

	it("serves a draft attachment download without the preview flag", async () => {
		const test = harness();
		const session = { user: { id: "member" } } as NonNullable<
			Parameters<MailAttachmentController["download"]>[2]
		>;
		await test.controller.draftAttachment(
			"draft",
			"attachment",
			undefined,
			session,
			test.response,
		);
		expect(test.draftRead).toHaveBeenCalledWith(
			"draft",
			"attachment",
			"member",
			false,
		);
		expect(test.headers.get("Content-Disposition")).toStartWith("attachment;");
	});
});
