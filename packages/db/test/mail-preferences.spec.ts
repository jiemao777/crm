import { describe, expect, it } from "bun:test";
import {
	applyMailDefaultFormatting,
	insertMailQuickText,
	plainMailDocument,
	readMailDocument,
	renderMailDocument,
} from "../src/mail-content";
import {
	defaultMailPreferences,
	mailComposeScenario,
	mailPreferenceOverride,
	normalizeMailPreferenceAddresses,
	normalizeMailSubjectPrefix,
	resolveMailPreferences,
} from "../src/mail-preferences";

describe("mail preference inheritance and document formatting", () => {
	it("inherits recipient, tracking and paste defaults while empty arrays and false override explicitly", () => {
		const baseline = defaultMailPreferences();
		expect(baseline).toMatchObject({
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
			pasteFormat: "preserve",
		});
		baseline.defaultCc.push("changed@example.test");
		baseline.defaultBcc.push("private@example.test");
		expect(defaultMailPreferences().defaultCc).toEqual([]);
		expect(defaultMailPreferences().defaultBcc).toEqual([]);
		const inherited = resolveMailPreferences({
			defaultCc: [" SALES@EXAMPLE.TEST ", "sales@example.test"],
			defaultBcc: ["archive@example.test"],
			defaultTracking: true,
			pasteFormat: "ask",
		});
		expect(inherited).toMatchObject({
			defaultCc: ["sales@example.test"],
			defaultBcc: ["archive@example.test"],
			defaultTracking: true,
			pasteFormat: "ask",
		});
		expect(
			resolveMailPreferences(inherited, {
				defaultCc: [],
				defaultBcc: [],
				defaultTracking: false,
				pasteFormat: "plain",
			}),
		).toMatchObject({
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
			pasteFormat: "plain",
		});
	});
	it("compares recipients by normalized values rather than array references", () => {
		const defaults = resolveMailPreferences({
			defaultCc: ["sales@example.test"],
			defaultBcc: ["archive@example.test"],
			defaultTracking: true,
		});
		const same = resolveMailPreferences(defaults, {
			defaultCc: [" SALES@EXAMPLE.TEST ", "sales@example.test"],
			defaultBcc: [...defaults.defaultBcc],
		});
		expect(mailPreferenceOverride(defaults, same)).toEqual({});
		const cleared = resolveMailPreferences(defaults, {
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
		});
		expect(mailPreferenceOverride(defaults, cleared)).toEqual({
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
		});
		const reordered = resolveMailPreferences(defaults, {
			defaultCc: ["first@example.test", "second@example.test"],
		});
		expect(mailPreferenceOverride(defaults, reordered).defaultCc).toEqual([
			"first@example.test",
			"second@example.test",
		]);
	});
	it("normalizes stable recipient order without mutating input or inherited recipient arrays", () => {
		const addresses = [
			" Sales@Example.Test ",
			"archive@example.test",
			"SALES@example.test",
		];
		expect(normalizeMailPreferenceAddresses(addresses)).toEqual([
			"sales@example.test",
			"archive@example.test",
		]);
		expect(addresses[0]).toBe(" Sales@Example.Test ");
		const defaults = resolveMailPreferences({
			defaultCc: addresses,
			defaultBcc: addresses,
		});
		const effective = resolveMailPreferences(defaults);
		effective.defaultCc.push("other@example.test");
		effective.defaultBcc.length = 0;
		expect(defaults.defaultCc).toEqual([
			"sales@example.test",
			"archive@example.test",
		]);
		expect(defaults.defaultBcc).toEqual([
			"sales@example.test",
			"archive@example.test",
		]);
	});
	it("returns fresh defaults and merges mailbox templates independently", () => {
		const baseline = defaultMailPreferences();
		expect(baseline).toMatchObject({
			readingMode: "split",
			fontFamily: "Calibri",
			fontSize: 16,
			pageSize: 100,
			bulkIntervalSeconds: 30,
		});
		baseline.defaultTemplates.new = "private-template";
		expect(defaultMailPreferences().defaultTemplates.new).toBeNull();
		const resolved = resolveMailPreferences(
			{
				fontFamily: "Arial",
				defaultTemplates: { new: "new-default", reply: "reply-default" },
			},
			{
				pageSize: 25,
				defaultTemplates: { reply: null, forward: "forward-account" },
			},
		);
		expect(resolved.fontFamily).toBe("Arial");
		expect(resolved.pageSize).toBe(25);
		expect(resolved.defaultTemplates).toEqual({
			new: "new-default",
			reply: null,
			forward: "forward-account",
		});
		expect(
			mailPreferenceOverride(defaultMailPreferences(), resolved),
		).toMatchObject({
			fontFamily: "Arial",
			pageSize: 25,
			defaultTemplates: { new: "new-default", forward: "forward-account" },
		});
	});
	it("maps reply-all defaults and merges English and Chinese subject prefixes only when enabled", () => {
		expect(mailComposeScenario("REPLY_ALL")).toBe("reply");
		expect(mailComposeScenario("FORWARD")).toBe("forward");
		expect(
			normalizeMailSubjectPrefix("Re: Fwd: 回复：转发: Quote", "reply"),
		).toBe("Re: Quote");
		expect(normalizeMailSubjectPrefix("Re: Quote", "forward", false)).toBe(
			"Fwd: Re: Quote",
		);
		expect(normalizeMailSubjectPrefix("Fwd: Forecast", "forward")).toBe(
			"Fwd: Forecast",
		);
	});
	it("round-trips font and alignment and escapes content in the sent HTML", () => {
		const document = readMailDocument({
			type: "doc",
			content: [
				{
					type: "paragraph",
					attrs: { textAlign: "center" },
					content: [
						{
							type: "text",
							text: "<quote>",
							marks: [
								{ type: "bold" },
								{
									type: "textStyle",
									attrs: {
										fontFamily: "Times New Roman",
										fontSize: "24px",
										color: "#0a6aff",
									},
								},
							],
						},
					],
				},
			],
		});
		const rendered = renderMailDocument(document);
		expect(rendered.html).toContain("text-align:center");
		expect(rendered.html).toContain(
			"font-family:Times New Roman;font-size:24px;color:#0A6AFF",
		);
		expect(rendered.html).toContain("&lt;quote&gt;");
		expect(rendered.text).toBe("<quote>");
		expect(readMailDocument(rendered.document)).toEqual(document);
	});
	it("rejects CSS injections, unknown styles and unsafe paragraph alignment", () => {
		for (const attrs of [
			{ fontFamily: "Arial;background:url(https://evil.test)" },
			{ fontSize: "16px;position:fixed" },
			{ color: "red" },
			{ color: "#123456" },
			{ background: "#FFFFFF" },
		]) {
			expect(() =>
				readMailDocument({
					type: "doc",
					content: [
						{
							type: "paragraph",
							content: [
								{
									type: "text",
									text: "unsafe",
									marks: [{ type: "textStyle", attrs }],
								},
							],
						},
					],
				}),
			).toThrow();
		}
		expect(() =>
			readMailDocument({
				type: "doc",
				content: [
					{ type: "paragraph", attrs: { textAlign: "left;background:red" } },
				],
			}),
		).toThrow();
	});
	it("fills only missing style properties and preserves signatures and quoted originals", () => {
		const document = readMailDocument({
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: "body",
							marks: [{ type: "textStyle", attrs: { color: "#CC0000" } }],
						},
					],
				},
				{
					type: "signature",
					attrs: { key: "signature-1" },
					content: plainMailDocument("Signature").content,
				},
				{
					type: "blockquote",
					content: plainMailDocument("Original mail").content,
				},
			],
		});
		const formatted = applyMailDefaultFormatting(
			document,
			defaultMailPreferences(),
		);
		expect(formatted.content[0]?.content?.[0]?.marks?.[0]?.attrs).toEqual({
			fontFamily: "Calibri",
			fontSize: "16px",
			color: "#CC0000",
		});
		expect(formatted.content.slice(1)).toEqual(document.content.slice(1));
		expect(document.content[0]?.content?.[0]?.marks?.[0]?.attrs).toEqual({
			color: "#CC0000",
		});
	});
	it("inserts multiline quick text before protected signature and original quote as literal text", () => {
		const document = readMailDocument({
			type: "doc",
			content: [
				...plainMailDocument("Existing").content,
				{
					type: "signature",
					attrs: { key: "signature-1" },
					content: plainMailDocument("Signature").content,
				},
				{ type: "blockquote", content: plainMailDocument("Original").content },
			],
		});
		const inserted = insertMailQuickText(
			document,
			"第一行\n<script>second</script>",
			defaultMailPreferences(),
		);
		expect(inserted.content.map((node) => node.type)).toEqual([
			"paragraph",
			"paragraph",
			"paragraph",
			"signature",
			"blockquote",
		]);
		expect(renderMailDocument(inserted).html).toContain(
			"&lt;script&gt;second&lt;/script&gt;",
		);
		expect(inserted.content.slice(-2)).toEqual(document.content.slice(-2));
		expect(() => insertMailQuickText(document, " \n")).toThrow();
	});
});
