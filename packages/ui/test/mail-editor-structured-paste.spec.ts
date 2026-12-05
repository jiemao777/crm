import { expect, it } from "bun:test";
import { readMailDocument } from "@crm/db/mail-content";
import { Schema, Slice } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { mailPasteTransaction } from "../src/lib/mail-editor-paste";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "inline*", group: "block" },
		bulletList: { content: "listItem+", group: "block" },
		orderedList: {
			content: "listItem+",
			group: "block",
			attrs: { start: { default: 1 } },
		},
		listItem: { content: "paragraph block*" },
		hardBreak: { inline: true, group: "inline" },
		text: { group: "inline" },
	},
	marks: {
		bold: {},
		textStyle: {
			attrs: {
				fontFamily: { default: null },
				fontSize: { default: null },
				color: { default: null },
			},
		},
	},
});

it("text-only clipboard paste becomes paragraphs and real lists in the typing style", () => {
	const doc = schema.node("doc", null, [schema.node("paragraph")]);
	const state = EditorState.create({
		doc,
		selection: TextSelection.create(doc, 1),
	});
	const text =
		"Hi Willie,\n\nCost Breakdown:\n-   Mold fee: USD 150\n-   Shipping: USD 55\n\nBest regards,  \nEric  ";
	const transaction = mailPasteTransaction(
		state,
		"preserve",
		text,
		Slice.empty,
		{ fontSize: "14px" },
		true,
	);
	const result = readMailDocument(transaction?.doc.toJSON());
	expect(result.content.map((node) => node.type)).toEqual([
		"paragraph",
		"paragraph",
		"paragraph",
		"bulletList",
		"paragraph",
		"paragraph",
		"paragraph",
	]);
	expect(result.content[1]?.content).toBeUndefined();
	expect(result.content[3]?.content).toHaveLength(2);
	expect(result.content[4]?.content).toBeUndefined();
	expect(JSON.stringify(result)).not.toContain('  "');
	expect(result.content[6]?.content?.[0]?.marks?.[0]?.attrs?.fontSize).toBe(
		"14px",
	);
	expect(result.content[6]?.content?.[0]?.text).toBe("Eric");
});
