import {
	type MailDocument,
	type MailNode,
	plainMailDocument,
	readMailDocument,
	structuredMailText,
} from "@crm/db/mail-content";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";

export function mailClipboardImageFiles(
	clipboard: DataTransfer | null,
): File[] {
	if (!clipboard) return [];
	const files: File[] = [];
	const seen = new Set<string>();
	const collect = (file: File | null) => {
		if (!file?.type.startsWith("image/")) return;
		const key = `${file.name}\u0000${file.type}\u0000${file.size}\u0000${file.lastModified}`;
		if (seen.has(key)) return;
		seen.add(key);
		files.push(file);
	};
	for (const file of Array.from(clipboard.files ?? [])) collect(file);
	for (const item of Array.from(clipboard.items ?? []))
		if (item.kind === "file") collect(item.getAsFile());
	return files;
}

function styled(
	node: MailNode,
	attrs: Record<string, unknown> | null,
): MailNode {
	if (node.type === "text") {
		if (!attrs) return node;
		return {
			...node,
			marks: [
				...(node.marks ?? []).filter((mark) => mark.type !== "textStyle"),
				{ type: "textStyle", attrs: attrs as MailNode["attrs"] },
			],
		};
	}
	return node.content
		? { ...node, content: node.content.map((child) => styled(child, attrs)) }
		: node;
}

export function mailPasteTransaction(
	state: EditorState,
	format: "plain" | "preserve",
	text: string,
	slice: Slice,
	attrs: Record<string, unknown> | null = null,
	textOnly = false,
) {
	let content = slice;
	if (format === "plain" || textOnly) {
		if (!text) return null;
		const normalized = text.replace(/\r\n?/g, "\n");
		const document: MailDocument =
			format === "plain"
				? plainMailDocument(
						normalized
							.split("\n")
							.map((line) => line.replace(/[ \t 　]+$/, ""))
							.join("\n"),
					)
				: structuredMailText(normalized);
		const mark = state.schema.marks.textStyle;
		const nodes = document.content.map((node) =>
			state.schema.nodeFromJSON(styled(node, mark ? attrs : null)),
		);
		content = Slice.maxOpen(Fragment.fromArray(nodes), false);
	}
	if (!content.content.size) return null;
	const transaction = state.tr
		.replaceSelection(content)
		.scrollIntoView()
		.setMeta("paste", true)
		.setMeta("uiEvent", "paste");
	readMailDocument(transaction.doc.toJSON());
	return transaction;
}
