import { expect, it } from "bun:test";
import { plainMailDocument } from "@crm/db/mail-content";
import { applyMailSuggestion } from "../lib/mail-assist-document";

it("replaces suggested text while preserving signatures, quotes and inline images", () => {
	const preserved = [
		{
			type: "signature" as const,
			attrs: { key: "fixture" },
			content: plainMailDocument("Eric").content,
		},
		{
			type: "blockquote" as const,
			content: plainMailDocument("Original buyer question").content,
		},
		{
			type: "paragraph" as const,
			content: [
				{
					type: "image" as const,
					attrs: { assetId: "fixture-image", alt: "Product" },
				},
			],
		},
	];
	const result = applyMailSuggestion(
		{
			type: "doc",
			content: [...plainMailDocument("Old draft").content, ...preserved],
		},
		"Reviewed draft",
	);
	expect(result.content[0]).toEqual(
		plainMailDocument("Reviewed draft").content[0],
	);
	expect(result.content.slice(1)).toEqual(preserved);
});
