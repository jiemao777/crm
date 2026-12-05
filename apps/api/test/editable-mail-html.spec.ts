import { expect, test } from "bun:test";
import { type MailNode, renderMailDocument } from "@crm/db/mail-content";
import { editableMailHtml } from "../src/google/editable-mail-html";

const image: MailNode = {
	type: "image",
	attrs: { assetId: "logo", alt: "signature" },
};
test("quoted replies keep pictures beside the text that referred to them", () => {
	const imported = editableMailHtml(
		'<p><b>Photo</b> <img src="CID:Logo&#64;source" style="width:150px"></p><table><tr><td>Model</td><td>482</td></tr></table><blockquote><ol><li>Earlier</li></ol></blockquote><p><img src="cid:logo@source" width="75"></p>',
		new Map([["logo@source", image]]),
	);
	expect(imported).toBeTruthy();
	const rendered = renderMailDocument(imported, [
		{ id: "logo", cid: "logo@crm.local", mimeType: "image/png" },
	]);
	expect(rendered.html).toMatch(
		/<strong>Photo<\/strong> <img[^>]*width="150"[^>]*><\/p><table/,
	);
	expect(rendered.html).toContain(
		'<blockquote style="margin:0;padding:0;border:0"><ol',
	);
	expect(rendered.html).toContain('width="75"');
	expect(rendered.text).toContain("Model\t482");
});
test("external content and unapproved images do not enter an outgoing quote", () => {
	const result = editableMailHtml(
		'<p><a href="https://example.com/catalog">Catalog</a><img src="https://example.com/pixel"><img src="cid:unknown"><span style="display:none">Hidden</span><script>secret</script><a href="javascript:void(0)">visible</a></p>',
		new Map(),
	);
	const { html, text } = renderMailDocument(result);
	expect(html).toContain('href="https://example.com/catalog"');
	expect(text).toBe("Catalogvisible");
	expect(html).not.toMatch(/javascript|pixel|cid:|<script|secret|Hidden/);
});
test("supported markup survives HTML-only imports and oversized shapes use the text alternative", () => {
	const result = editableMailHtml(
		'<div style="text-align:right;line-height:1.5"><span style="font-family:Arial;font-size:12pt;background-color:#ffe">正文</span></div>',
		new Map(),
	);
	expect(renderMailDocument(result).html).toContain(
		'style="margin:0;text-align:right;line-height:1.5"',
	);
	expect(renderMailDocument(result).html).toContain("background-color:#FFFFEE");
	expect(
		editableMailHtml(
			`${"<div>".repeat(70)}large${"</div>".repeat(70)}`,
			new Map(),
		),
	).toBeNull();
});

test("unknown HTML tags preserve their text without discarding supported formatting", () => {
	const document = editableMailHtml(
		"<p><strong>Quote</strong> <constructor>details</constructor></p>",
		new Map(),
	);
	expect(renderMailDocument(document).html).toBe(
		'<p style="margin:0"><strong>Quote</strong> details</p>',
	);
});
test("quoted replies collapse blank lines, keep red answers and drop grid borders from layout tables", () => {
	const imported = editableMailHtml(
		'<div>Hi</div><div><br></div><div><br></div><div>Thanks<br></div><div><font color="#ff0000"><b>A: Yes</b></font></div><table cellspacing="0"><tr><td>Eric Chen</td><td style="background:rgb(239,239,239)">Sales</td></tr></table><table border="1"><tr><td>Model</td></tr></table>',
		new Map(),
		{ quote: true },
	);
	expect(imported).toBeTruthy();
	const kinds = imported?.content.map((node) => node.type);
	expect(kinds).toEqual([
		"paragraph",
		"paragraph",
		"paragraph",
		"paragraph",
		"table",
		"table",
	]);
	expect(imported?.content[1]?.content).toBeUndefined();
	expect(imported?.content[2]?.content?.map((node) => node.type)).toEqual([
		"text",
	]);
	const rendered = renderMailDocument(imported);
	expect(rendered.html).toContain("color:#CC0000");
	expect(rendered.html).toContain("background-color:#EFEFEF");
	expect(rendered.html.match(/border:1px solid/g)).toHaveLength(1);
});
test("quoted signature tables lose rows that only held spacing", () => {
	const imported = editableMailHtml(
		'<table><tr><td>Eric Chen</td></tr><tr><td height="30"><div><br></div></td></tr><tr><td><br></td><td> <br></td></tr><tr><td></td><td>eric@ingcho.com</td></tr></table><table><tr><td><br></td></tr></table>',
		new Map(),
		{ quote: true },
	);
	expect(imported?.content).toHaveLength(1);
	expect(imported?.content[0]?.content).toHaveLength(2);
	expect(imported?.content[0]?.content?.[1]?.content?.[0]?.content).toEqual([
		{ type: "paragraph" },
	]);
});
test("draft imports keep their original structure without the quote cleanup", () => {
	const imported = editableMailHtml(
		"<div>Hi</div><div><br></div><div><br></div><table><tr><td>A</td></tr></table>",
		new Map(),
	);
	expect(imported?.content).toHaveLength(4);
	expect(imported?.content[3]?.attrs).toBeUndefined();
});
