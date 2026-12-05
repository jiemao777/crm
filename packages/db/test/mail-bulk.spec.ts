import { expect, it } from "bun:test";
import {
	personalizeMailDocument,
	replaceMailVariables,
} from "../src/mail-bulk";
import {
	mailDocumentText,
	plainMailDocument,
	readMailDocument,
	renderMailDocument,
} from "../src/mail-content";

const recipient = {
	email: "recipient@example.test",
	name: "Alice <Test>",
	company: "A&B",
};

it("keeps protected signatures and quotations while personalizing actual authored text", () => {
	const document = readMailDocument({
		type: "doc",
		content: [
			...plainMailDocument("Hello {{name}} at {{company}}").content,
			{
				type: "signature",
				attrs: { key: "signature" },
				content: plainMailDocument("Signed {{name}}").content,
			},
			{
				type: "blockquote",
				content: plainMailDocument("Original {{company}}").content,
			},
		],
	});
	const before = JSON.stringify(document);
	const result = personalizeMailDocument(document, recipient);
	expect(mailDocumentText(result)).toBe(
		"Hello Alice <Test> at A&B\nSigned {{name}}\nOriginal {{company}}",
	);
	expect(renderMailDocument(result).html).toContain(
		"Alice &lt;Test&gt; at A&amp;B",
	);
	expect(JSON.stringify(document)).toBe(before);
});

it("remaps copied assets inside a protected quote without replacing its original words", () => {
	const result = personalizeMailDocument(
		{
			type: "doc",
			content: [
				{
					type: "blockquote",
					content: [
						{
							type: "paragraph",
							content: [
								{ type: "text", text: "{{name}}" },
								{
									type: "image",
									attrs: { assetId: "source-asset", alt: "{{company}}" },
								},
							],
						},
					],
				},
			],
		},
		recipient,
		new Map([["source-asset", "cloned-asset"]]),
	);
	expect(JSON.stringify(result)).toContain("cloned-asset");
	expect(JSON.stringify(result)).toContain("{{company}}");
	expect(mailDocumentText(result)).toContain("{{name}}");
});

it("escapes legacy HTML replacements and leaves unrelated template placeholders visible", () => {
	expect(
		replaceMailVariables("{{name}} {{company}} {{unknown}}", recipient, true),
	).toBe("Alice &lt;Test&gt; A&amp;B {{unknown}}");
});
