import {
	type MailDocument,
	type MailNode,
	readMailDocument,
} from "./mail-content";

export type MailBulkRecipient = {
	email: string;
	name: string;
	company: string;
};

export function replaceMailVariables(
	value: string,
	recipient: MailBulkRecipient,
	html = false,
) {
	return value.replace(
		/\{\{\s*(email|name|company)\s*\}\}/g,
		(_match, key: keyof MailBulkRecipient) =>
			html
				? recipient[key].replace(
						/[&<>"']/g,
						(character) =>
							({
								"&": "&amp;",
								"<": "&lt;",
								">": "&gt;",
								'"': "&quot;",
								"'": "&#39;",
							})[character] ?? character,
					)
				: recipient[key],
	);
}

export function personalizeMailDocument(
	input: unknown,
	recipient: MailBulkRecipient,
	assets: ReadonlyMap<string, string> = new Map(),
): MailDocument {
	const document = readMailDocument(input);
	function visit(node: MailNode, apply: boolean): MailNode {
		const replace =
			apply && node.type !== "blockquote" && node.type !== "signature";
		return {
			...node,
			...(node.type === "text" && replace
				? { text: replaceMailVariables(node.text ?? "", recipient) }
				: {}),
			...(typeof node.attrs?.assetId === "string"
				? {
						attrs: {
							...node.attrs,
							assetId: assets.get(node.attrs.assetId) ?? node.attrs.assetId,
						},
					}
				: {}),
			...(node.content
				? { content: node.content.map((child) => visit(child, replace)) }
				: {}),
		};
	}
	return readMailDocument(visit(document, true));
}
