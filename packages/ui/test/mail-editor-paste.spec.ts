import { describe, expect, it } from "bun:test";
import { mailDocumentText, readMailDocument } from "@crm/db/mail-content";
import { Fragment, Schema, Slice } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { mailPasteTransaction } from "../src/lib/mail-editor-paste";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "inline*", group: "block" },
		text: { group: "inline" },
	},
	marks: {
		bold: {},
		link: { attrs: { href: {} } },
		textStyle: {
			attrs: {
				fontFamily: { default: null },
				fontSize: { default: null },
				color: { default: null },
			},
		},
	},
});
const { bold, link, textStyle } = schema.marks;
if (!bold || !link || !textStyle)
	throw new Error("Missing mail paste fixture marks.");
function state(text = "before after", from = 8, to = from) {
	const doc = schema.node("doc", null, [
		schema.node("paragraph", null, text ? schema.text(text) : undefined),
	]);
	return EditorState.create({
		doc,
		selection: TextSelection.create(doc, from, to),
	});
}
function rich(text = "Rich text") {
	return new Slice(
		Fragment.from(
			schema.text(text, [
				bold.create(),
				link.create({ href: "https://example.test/path" }),
			]),
		),
		0,
		0,
	);
}
describe("validated mail paste transactions", () => {
	it("preserves supported clipboard marks at the actual selection without mutating the prior state", () => {
		const previous = state();
		const transaction = mailPasteTransaction(
			previous,
			"preserve",
			"Rich text",
			rich(),
		);
		expect(transaction?.doc.textContent).toBe("before Rich textafter");
		expect(
			transaction?.doc.nodeAt(8)?.marks.map((mark) => mark.type.name),
		).toEqual(["bold", "link"]);
		expect(previous.doc.textContent).toBe("before after");
		expect(transaction?.getMeta("uiEvent")).toBe("paste");
	});
	it("removes clipboard marks, applies the compose font and preserves literal text and line breaks", () => {
		const previous = state("", 1);
		const transaction = mailPasteTransaction(
			previous,
			"plain",
			"<literal>\r\n\r\n中文",
			rich(),
			{ fontFamily: "Verdana", fontSize: "20px", color: "#006B4F" },
		);
		const document = readMailDocument(transaction?.doc.toJSON());
		expect(mailDocumentText(document)).toBe("<literal>\n\n中文");
		expect(document.content).toHaveLength(3);
		expect(document.content[0]?.content?.[0]?.marks).toEqual([
			{
				type: "textStyle",
				attrs: { fontFamily: "Verdana", fontSize: "20px", color: "#006B4F" },
			},
		]);
		expect(JSON.stringify(document)).not.toContain('"bold"');
		expect(JSON.stringify(document)).not.toContain('"link"');
	});
	it("replaces only the selected range and leaves adjacent content and marks intact", () => {
		const previous = state("before REMOVE after", 8, 14);
		const transaction = mailPasteTransaction(previous, "plain", "new", rich());
		expect(transaction?.doc.textContent).toBe("before new after");
		expect(previous.doc.textContent).toBe("before REMOVE after");
	});
	it("rejects unsafe links and invalid formatting before any transaction is dispatched", () => {
		const previous = state();
		for (const mark of [
			link.create({ href: "javascript:alert(1)" }),
			textStyle.create({ color: "#123456" }),
		]) {
			const unsafe = new Slice(
				Fragment.from(schema.text("unsafe", [mark])),
				0,
				0,
			);
			expect(() =>
				mailPasteTransaction(previous, "preserve", "unsafe", unsafe),
			).toThrow();
			expect(previous.doc.textContent).toBe("before after");
		}
	});
	it("checks the entire resulting document size while keeping the previous document usable", () => {
		const previous = state("x".repeat(200000), 1);
		expect(() =>
			mailPasteTransaction(previous, "plain", "x".repeat(200000), rich()),
		).toThrow();
		expect(previous.doc.textContent).toHaveLength(200000);
	});
	it("ignores empty text or empty clipboard slices", () => {
		expect(mailPasteTransaction(state(), "plain", "", rich())).toBeNull();
		expect(
			mailPasteTransaction(state(), "preserve", "", Slice.empty),
		).toBeNull();
	});
});
