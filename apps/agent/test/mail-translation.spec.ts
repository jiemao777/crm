import { describe, expect, it } from "bun:test";
import { serialize } from "parse5";
import { translationParts } from "../agent/lib/mail-translation";

describe("mail translation document boundaries", () => {
	it("keeps paragraphs and whitespace in plain messages", () => {
		const body = "Hello Alex,\n\n24 bottles\n\nThank you.\n";
		const result = translationParts(body);
		expect(result.document).toBeNull();
		expect(result.parts.map((part) => part.text).join("")).toBe(body);
	});
	it("translates visible text without changing links, CID images or table structure", () => {
		const result = translationParts(
			"fallback",
			'<style>p { color:red }</style><script>secret()</script><table><tr><td>Hello</td></tr></table><a href="https://example.test/order">Order</a><img src="cid:photo">',
		);
		expect(result.parts.map((part) => part.text)).toEqual(["Hello", "Order"]);
		for (const part of result.parts)
			if (part.node) part.node.value = "译文<script>unsafe()</script>";
		if (!result.document) throw new Error("Expected HTML document");
		const html = serialize(result.document);
		expect(html).toContain("<table><tbody><tr><td>译文&lt;script&gt;");
		expect(html).toContain('href="https://example.test/order"');
		expect(html).toContain('src="cid:photo"');
		expect(html).not.toContain("<script>unsafe()");
	});
	it("retains long quoted history rather than silently truncating it", () => {
		const history = "Previous order details. ".repeat(700);
		const result = translationParts(
			"",
			`<p>Latest reply</p><blockquote>${history}</blockquote>`,
		);
		expect(result.parts.map((part) => part.text)).toEqual([
			"Latest reply",
			history,
		]);
	});
});
