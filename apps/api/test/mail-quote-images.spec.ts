import { expect, test } from "bun:test";
import { readMailDocument, renderMailDocument } from "@crm/db/mail-content";
import {
	quotedImageWidths,
	unscaledQuoteImages,
} from "../src/google/mail-quote-images";

test("quoted CID images retain explicit widths and ignore remote images or unsafe dimensions", () => {
	const widths = quotedImageWidths(`
		<img src="cid:Logo@original" width="150" height="35">
		<img src="CID:Boat&#64;original" width="759" style="height:496px; width:376px">
		<img src="https://example.invalid/cid:remote" width="100">
		<img src="cid:large" width="9000">
		<img src="cid:percent" style="max-width:300px; width:100%">
	`);
	expect([...widths]).toEqual([
		["logo@original", 150],
		["boat@original", 376],
	]);
});

test("restoring widths only changes unsized images in the quoted document", () => {
	const image = (assetId: string, width?: number) => ({
		type: "image",
		attrs: { assetId, alt: "", ...(width ? { width } : {}) },
	});
	const document = readMailDocument({
		type: "doc",
		content: [
			{ type: "paragraph", content: [image("newImage")] },
			{
				type: "blockquote",
				content: [
					{
						type: "paragraph",
						content: [image("oldLogo"), image("sizedBoat", 376)],
					},
				],
			},
		],
	});
	const missing = unscaledQuoteImages(document);
	expect([...missing.keys()]).toEqual(["oldLogo"]);
	const [logo] = missing.get("oldLogo") ?? [];
	if (!logo) throw new Error("Expected the quoted image to be present");
	logo.width = 150;
	const { html } = renderMailDocument(
		document,
		["newImage", "oldLogo", "sizedBoat"].map((id) => ({
			id,
			cid: `${id}@crm.local`,
			mimeType: "image/png",
		})),
	);
	expect(html).toContain('src="cid:oldLogo@crm.local" alt="" width="150"');
	expect(html).toContain('src="cid:sizedBoat@crm.local" alt="" width="376"');
	expect(html).toContain('src="cid:newImage@crm.local" alt="" style=');
});
