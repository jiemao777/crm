import { describe, expect, it } from "bun:test";
import { ThreadMessage } from "@crm/ui/components/thread-message";
import {
	canRenderEmailAsText,
	EMAIL_FRAME_SANDBOX,
	mailFileAttachments,
	resolveCidImages,
} from "@crm/ui/lib/email-html";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const attachments = [
	{ id: "attachment-1", filename: "logo.png", contentId: "<Logo@Mail>" },
];

describe("email HTML attachments", () => {
	it("keeps a simple self-mail body directly visible after client hydration", () => {
		expect(canRenderEmailAsText("<p>test</p>", "test")).toBe(true);
		expect(
			canRenderEmailAsText(
				"<p>First</p><p>Second<br />Third</p>",
				"First\nSecond\nThird",
			),
		).toBe(true);
		expect(
			canRenderEmailAsText("<p><strong>Formatted</strong></p>", "Formatted"),
		).toBe(false);
		expect(
			canRenderEmailAsText('<p style="color:red">Formatted</p>', "Formatted"),
		).toBe(false);
		expect(canRenderEmailAsText('<img src="cid:logo@mail">', "Logo")).toBe(
			false,
		);
		expect(canRenderEmailAsText("<p>test</p>", null)).toBe(false);
	});
	it("uses the same-origin authenticated API proxy by default", () => {
		expect(resolveCidImages('<img src="cid:logo@mail">', attachments)).toBe(
			'<img src="/api/mail/attachments/attachment-1?preview=1">',
		);
	});

	it("resolves CID images to authenticated attachment URLs", () => {
		expect(
			resolveCidImages(
				'<img width="120" src="cid:logo@mail" alt="Logo">',
				attachments,
				"http://localhost:3002",
			),
		).toBe(
			'<img width="120" src="http://localhost:3002/api/mail/attachments/attachment-1?preview=1" alt="Logo">',
		);
	});

	it("supports single quotes, case differences and attribute whitespace", () => {
		expect(
			resolveCidImages("<IMG SRC = 'cid:LOGO@MAIL'>", attachments, ""),
		).toBe("<IMG SRC = '/api/mail/attachments/attachment-1?preview=1'>");
	});

	it("leaves missing attachments and remote images unchanged", () => {
		const html =
			'<img src="cid:missing"><img src="https://example.com/logo.png">';
		expect(resolveCidImages(html, attachments, "")).toBe(html);
	});

	it("does not rewrite data attributes as image sources", () => {
		const html =
			'<img data-src="cid:logo@mail" src="https://example.com/logo.png">';
		expect(resolveCidImages(html, attachments, "")).toBe(html);
	});

	it("lists files separately from images used in the current or quoted body", () => {
		const files = [
			...attachments,
			{ id: "quote-photo", filename: "old-photo.jpg", contentId: "old@mail" },
			{ id: "photo", filename: "1.jpg", contentId: null },
			{ id: "pdf", filename: "quote.pdf", contentId: "quote@mail" },
		];
		const html =
			'<IMG SRC = \'cid:LOGO@MAIL\'><blockquote><img src="cid:old@mail"></blockquote><a href="cid:quote@mail">Download quote</a>';
		expect(mailFileAttachments(html, files).map(({ id }) => id)).toEqual([
			"photo",
			"pdf",
		]);
		expect(mailFileAttachments(null, files)).toEqual(files);
		expect(resolveCidImages(html, files)).toContain(
			"/api/mail/attachments/quote-photo?preview=1",
		);
	});

	it("encodes attachment identifiers in the URL", () => {
		expect(
			resolveCidImages(
				'<img src="cid:logo@mail">',
				[
					{
						id: "folder/id?value",
						filename: "logo.png",
						contentId: "Logo@Mail",
					},
				],
				"",
			),
		).toContain("folder%2Fid%3Fvalue?preview=1");
	});
});

describe("email frame isolation", () => {
	it("renders an escaped plaintext fallback on the server without DOM APIs", () => {
		const rendered = renderToStaticMarkup(
			createElement(ThreadMessage, {
				from: "Sender",
				fromEmail: "sender@example.com",
				sentAt: "Today",
				direction: "INBOUND",
				body: "Plain <text>",
				html: '<html><body><p style="color:red">HTML</p></body></html>',
			}),
		);
		expect(rendered).toContain("Plain &lt;text&gt;");
		expect(rendered).not.toContain("<iframe");
	});

	it("does not grant script execution, forms or parent navigation", () => {
		const permissions = EMAIL_FRAME_SANDBOX.split(" ");
		expect(permissions).toContain("allow-same-origin");
		expect(permissions).not.toContain("allow-scripts");
		expect(permissions).not.toContain("allow-forms");
		expect(permissions).not.toContain("allow-top-navigation");
		expect(permissions).not.toContain(
			"allow-top-navigation-by-user-activation",
		);
	});
});
