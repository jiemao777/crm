import { describe, expect, it } from "bun:test";
import {
	applyMailPlaceholders,
	insertMailSignature,
	mailPlaceholderNames,
	plainMailDocument,
	remapMailAssets,
	renderMailDocument,
} from "../src/mail-content";

describe("mail template snapshot rules", () => {
	it("keeps substituted customer values as escaped text and preserves formatting", () => {
		const document = plainMailDocument("Hello {{customerName}}");
		document.content[0]!.content![0]!.marks = [{ type: "bold" }];
		const filled = applyMailPlaceholders(document, "Quote {{companyName}}", {
			customerName: "<img src=x onerror=alert(1)>",
			companyName: "Glass & Co",
		});
		expect(filled.subject).toBe("Quote Glass & Co");
		expect(renderMailDocument(filled.document).html).toContain(
			"<strong>Hello &lt;img",
		);
	});
	it("never silently removes missing, unknown, or split placeholders", () => {
		expect(() =>
			applyMailPlaceholders(plainMailDocument("{{customerName}}"), "", {}),
		).toThrow();
		expect(() =>
			mailPlaceholderNames(plainMailDocument("{{unknown}}")),
		).toThrow();
		const split = plainMailDocument("");
		split.content[0]!.content = [
			{ type: "text", text: "{{customer" },
			{ type: "text", text: "Name}}", marks: [{ type: "bold" }] },
		];
		expect(() => mailPlaceholderNames(split)).toThrow();
	});
	it("keeps signatures before quotations and replaces the prior signature", () => {
		const document = plainMailDocument("My body");
		document.content.push({
			type: "blockquote",
			content: plainMailDocument("Original").content,
		});
		const signature = {
			type: "signature",
			attrs: { key: "signature" },
			content: plainMailDocument("Company").content,
		};
		const once = insertMailSignature(document, signature);
		const twice = insertMailSignature(once, signature);
		expect(twice).toEqual(once);
		expect(twice.content.map((node) => node.type)).toEqual([
			"paragraph",
			"signature",
			"blockquote",
		]);
	});
	it("remaps assets without changing the stored template or its other nodes", () => {
		const document = plainMailDocument("Body");
		document.content[0]!.content!.push({
			type: "image",
			attrs: { assetId: "oldAsset", alt: "Logo" },
		});
		const remapped = remapMailAssets(
			document,
			new Map([["oldAsset", "newAsset"]]),
		);
		expect(document.content[0]!.content![1]!.attrs?.assetId).toBe("oldAsset");
		expect(remapped.content[0]!.content![1]!.attrs?.assetId).toBe("newAsset");
	});
});
