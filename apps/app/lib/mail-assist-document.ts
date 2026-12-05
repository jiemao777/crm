import {
	type MailDocument,
	type MailNode,
	plainMailDocument,
	readMailDocument,
} from "@crm/db/mail-content";

export function applyMailSuggestion(
	current: unknown,
	body: string,
): MailDocument {
	const document = readMailDocument(current);
	const retained = document.content.flatMap((node) => {
		if (node.type === "signature" || node.type === "blockquote") return [node];
		const images = (value: MailNode): MailNode[] =>
			value.type === "image" ? [value] : (value.content ?? []).flatMap(images);
		const assets = images(node);
		return assets.length
			? [{ type: "paragraph" as const, content: assets }]
			: [];
	});
	return {
		type: "doc",
		content: [...plainMailDocument(body).content, ...retained],
	};
}
