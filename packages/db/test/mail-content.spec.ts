import { describe, expect, it } from "bun:test";
import {
	insertMailSignature,
	mailDocumentAssetIds,
	mailDocumentText,
	plainMailDocument,
	readMailDocument,
	renderMailDocument,
	safeMailLink,
	structuredMailText,
} from "../src/mail-content";

const paragraph = (text: string) => ({
	type: "paragraph",
	content: [{ type: "text", text }],
});
describe("canonical mail content", () => {
	it("keeps Chinese text and escapes HTML rather than interpreting it", () => {
		const rendered = renderMailDocument(
			plainMailDocument('玻璃餐盒\n<script>alert("x")</script>'),
		);
		expect(rendered.text).toBe('玻璃餐盒\n<script>alert("x")</script>');
		expect(rendered.html).toContain("&lt;script&gt;");
		expect(rendered.html).not.toContain("<script>");
	});
	it("normalizes link metadata and generates only safe allowed formatting", () => {
		const document = {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: "报价",
							marks: [
								{
									type: "link",
									attrs: {
										href: "https://example.test/quote?a=1&b=2",
										target: "_blank",
										rel: "opener",
										class: "anything",
										title: null,
									},
								},
								{ type: "bold" },
							],
						},
					],
				},
			],
		};
		const result = renderMailDocument(document);
		expect(result.html).toContain(
			'<a href="https://example.test/quote?a=1&amp;b=2" rel="noopener noreferrer">',
		);
		expect(result.html).toContain("<strong>");
		expect(result.html).not.toContain('class="anything"');
		expect(readMailDocument(result.document)).toEqual(result.document);
	});
	it("rejects unknown nodes, event attributes and malformed nesting", () => {
		for (const node of [
			{ type: "script", content: [] },
			{ type: "paragraph", attrs: { onclick: "alert(1)" } },
			{ type: "paragraph", content: [paragraph("nested block")] },
		])
			expect(() =>
				readMailDocument({ type: "doc", content: [node] }),
			).toThrow();
	});
	it("keeps highlight and line spacing across draft JSON and mail HTML", () => {
		const draft = readMailDocument({
			type: "doc",
			content: [
				{
					type: "paragraph",
					attrs: { lineHeight: "1.5", textAlign: "center" },
					content: [
						{
							type: "text",
							text: "报价",
							marks: [
								{
									type: "textStyle",
									attrs: { color: "#333333", backgroundColor: "#fff2a8" },
								},
							],
						},
					],
				},
			],
		});
		const rendered = renderMailDocument(JSON.parse(JSON.stringify(draft)));
		expect(rendered.document).toEqual(draft);
		expect(rendered.html).toBe(
			'<p style="margin:0;text-align:center;line-height:1.5"><span style="color:#333333;background-color:#FFF2A8">报价</span></p>',
		);
		expect(rendered.text).toBe("报价");
		expect(() =>
			renderMailDocument({
				...draft,
				content: [
					{ ...draft.content[0], attrs: { lineHeight: "1; color:red" } },
				],
			}),
		).toThrow("Unsupported mail line spacing");
		expect(() =>
			renderMailDocument({
				type: "doc",
				content: [
					{
						type: "paragraph",
						content: [
							{
								type: "text",
								text: "a",
								marks: [
									{
										type: "textStyle",
										attrs: { backgroundColor: "url(https://example.test)" },
									},
								],
							},
						],
					},
				],
			}),
		).toThrow("Unsupported mail highlight color");
	});
	it("rejects unsafe protocols, relative links, credentials and control characters", () => {
		for (const link of [
			"javascript:alert(1)",
			"data:text/html,x",
			"file:///etc/passwd",
			"/api/private",
			"https://user:secret@example.test",
			"https://example.test/%0aevil",
			"https://example.test/\nx",
		])
			expect(() => safeMailLink(link)).toThrow();
		for (const link of [
			"https://example.test",
			"http://example.test",
			"mailto:buyer@example.test",
			"tel:+8612345678901",
		])
			expect(safeMailLink(link)).toBe(link);
	});
	it("generates portable list and table HTML plus readable plain text", () => {
		const document = {
			type: "doc",
			content: [
				{
					type: "orderedList",
					attrs: { start: 2, type: null },
					content: [{ type: "listItem", content: [paragraph("样品")] }],
				},
				{
					type: "table",
					content: [
						{
							type: "tableRow",
							content: [
								{
									type: "tableHeader",
									attrs: { colspan: 1, rowspan: 1, colwidth: null },
									content: [paragraph("产品")],
								},
								{ type: "tableCell", content: [paragraph("价格")] },
							],
						},
					],
				},
			],
		};
		const result = renderMailDocument(document);
		expect(result.text).toBe("样品\n产品\t价格");
		expect(result.html).toContain('<ol start="2">');
		expect(result.html).toContain("<table");
		expect(result.html).toContain("<th");
	});
	it("uses only supplied CID assets, never CRM or remote image URLs", () => {
		const document = {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{ type: "image", attrs: { assetId: "image1", alt: 'Logo "test"' } },
					],
				},
			],
		};
		expect(() => renderMailDocument(document)).toThrow("unavailable");
		const result = renderMailDocument(document, [
			{ id: "image1", cid: "image1@crm.local", mimeType: "image/png" },
		]);
		expect(result.html).toContain('src="cid:image1@crm.local"');
		expect(result.html).toContain("&quot;test&quot;");
		expect(result.assetIds).toEqual(["image1"]);
		expect(() =>
			renderMailDocument(document, [
				{ id: "image1", cid: "image1@crm.local", mimeType: "image/svg+xml" },
			]),
		).toThrow();
		expect(() =>
			readMailDocument({
				type: "doc",
				content: [
					{
						type: "paragraph",
						content: [
							{
								type: "image",
								attrs: { assetId: "image1", src: "https://example.test/pixel" },
							},
						],
					},
				],
			}),
		).toThrow();
	});
	it("inserts one frozen signature before the quote and replaces only the prior signature", () => {
		const original = readMailDocument({
			type: "doc",
			content: [
				paragraph("My reply"),
				{ type: "blockquote", content: [paragraph("Original body")] },
			],
		});
		const signature = readMailDocument({
			type: "doc",
			content: [
				{
					type: "signature",
					attrs: { key: "personal1" },
					content: [paragraph("Eric Chen")],
				},
			],
		}).content[0];
		if (!signature) throw new Error("Missing fixture signature");
		const once = insertMailSignature(original, signature);
		expect(insertMailSignature(once, signature)).toEqual(once);
		expect(once.content.map((node) => node.type)).toEqual([
			"paragraph",
			"signature",
			"blockquote",
		]);
		expect(renderMailDocument(once).text).toBe(
			"My reply\nEric Chen\nOriginal body",
		);
	});
	it("deduplicates references while preserving separate image positions", () => {
		const image = { type: "image", attrs: { assetId: "image1", alt: "" } };
		const document = readMailDocument({
			type: "doc",
			content: [{ type: "paragraph", content: [image, image] }],
		});
		expect(mailDocumentAssetIds(document)).toEqual(["image1"]);
	});
	it("rejects cyclic, oversized and deeply nested content with bounded traversal", () => {
		const cycle: Record<string, unknown> = { type: "blockquote" };
		cycle.content = [cycle];
		expect(() => readMailDocument({ type: "doc", content: [cycle] })).toThrow(
			"cycle",
		);
		expect(() => plainMailDocument("x".repeat(200001))).toThrow();
		let deep: unknown = paragraph("deep");
		for (let i = 0; i < 40; i++) deep = { type: "blockquote", content: [deep] };
		expect(() => readMailDocument({ type: "doc", content: [deep] })).toThrow(
			"complex",
		);
	});
});

describe("structured plain-text paste", () => {
	it("turns blank-line blocks, list markers and markdown emphasis into mail structure", () => {
		const document = structuredMailText(
			"Hi Willie,  \n\n**Cost Breakdown:**\n-   Mold fee: USD 150\n-   Shipping: USD 55\n\n1. First\n2. Second\n\nBest regards,  \nEric  \nIngcho Glass\n",
		);
		expect(document.content.map((node) => node.type)).toEqual([
			"paragraph",
			"paragraph",
			"paragraph",
			"bulletList",
			"paragraph",
			"orderedList",
			"paragraph",
			"paragraph",
			"paragraph",
			"paragraph",
		]);
		expect([1, 4, 6].map((index) => document.content[index]?.content)).toEqual([
			undefined,
			undefined,
			undefined,
		]);
		expect(document.content[2]?.content?.[0]?.marks).toEqual([
			{ type: "bold" },
		]);
		expect(document.content[3]?.content).toHaveLength(2);
		expect(
			document.content.slice(7).map((node) => node.content?.[0]?.text),
		).toEqual(["Best regards,", "Eric", "Ingcho Glass"]);
		expect(mailDocumentText(document)).not.toMatch(/ \n| {2}$/);
	});
	it("does not mistake decimals for numbered items", () => {
		const document = structuredMailText("1.5 kg glass\n1、报价");
		expect(document.content.map((node) => node.type)).toEqual([
			"paragraph",
			"orderedList",
		]);
	});
});

describe("plain layout tables and cell backgrounds", () => {
	it("render without grid borders and keep the background", () => {
		const rendered = renderMailDocument({
			type: "doc",
			content: [
				{
					type: "table",
					attrs: { layout: "plain" },
					content: [
						{
							type: "tableRow",
							content: [
								{
									type: "tableCell",
									attrs: { colspan: 1, rowspan: 1, background: "#efefef" },
									content: [
										{
											type: "paragraph",
											content: [{ type: "text", text: "Header" }],
										},
									],
								},
							],
						},
					],
				},
			],
		});
		expect(rendered.html).toContain("background-color:#EFEFEF");
		expect(rendered.html).not.toContain("border:1px solid");
		expect(() =>
			readMailDocument({
				type: "doc",
				content: [{ type: "table", attrs: { layout: "grid" }, content: [] }],
			}),
		).toThrow();
	});
});
