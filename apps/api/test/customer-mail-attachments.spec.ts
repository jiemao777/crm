import { describe, expect, it } from "bun:test";
import { customerMailAttachments } from "../src/activities/customer-mail-attachments";

describe("customer timeline mail attachments", () => {
	const current = { filename: "image.png", contentId: "<current>" };
	const quoted = { filename: "image.png", contentId: "<old>" };
	const file = { filename: "quote.pdf", contentId: null };
	const files = [quoted, current, file];

	it("separates nested reply images by CID and keeps separately attached files", () => {
		const html =
			'<img src="CID:CURRENT"><div class="gmail_quote"><blockquote><img src="cid:old"></blockquote></div>';
		expect(customerMailAttachments(html, files)).toEqual({
			attachments: [current, file],
			quotedAttachments: [quoted],
		});
	});

	it("shows an image explicitly reused outside a quotation", () => {
		const html =
			'<blockquote><img src="cid:old"></blockquote><img src="cid:old">';
		expect(customerMailAttachments(html, files)).toEqual({
			attachments: files,
			quotedAttachments: [],
		});
	});

	it("retains standalone and legacy attachments without a matching inline reference", () => {
		for (const html of [
			null,
			'<blockquote><img src="https://example.org/image.png"></blockquote>',
		])
			expect(customerMailAttachments(html, files)).toEqual({
				attachments: files,
				quotedAttachments: [],
			});
	});

	it("handles a linked file in the history following an Outlook reply header", () => {
		const html =
			'<img src="cid:current"><div id="divRplyFwdMsg">From: Sender</div><a href="cid:old">Prior file</a>';
		expect(customerMailAttachments(html, files)).toEqual({
			attachments: [current, file],
			quotedAttachments: [quoted],
		});
	});
});
