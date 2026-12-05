"use client";
import { readMailDocument, safeMailLink, type MailNode } from "@crm/db/mail-content";
import { Fragment, type ReactNode } from "react";

export function CustomerFollowUpContent({ document, companyId, attachments }: { document: unknown; companyId: string; attachments: { id: string; name: string }[] }) {
	let parsed;
	try { parsed = readMailDocument(document); } catch { return null; }
	const url = (id: string) => `/api/customer-documents/private/${encodeURIComponent(companyId)}/${encodeURIComponent(id)}`;
	function node(value: MailNode, index: number): ReactNode {
		const children = value.content?.map(node);
		if (value.type === "text") {
			let text: ReactNode = value.text;
			for (const mark of value.marks ?? []) {
				if (mark.type === "bold") text = <strong>{text}</strong>;
				if (mark.type === "italic") text = <em>{text}</em>;
				if (mark.type === "underline") text = <u>{text}</u>;
				if (mark.type === "strike") text = <s>{text}</s>;
				if (mark.type === "code") text = <code>{text}</code>;
				if (mark.type === "link") { const href = safeMailLink(mark.attrs?.href); if (href) text = <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>; }
			}
			return <Fragment key={index}>{text}</Fragment>;
		}
		if (value.type === "hardBreak") return <br key={index} />;
		if (value.type === "image") { const id = String(value.attrs?.assetId ?? ""); return attachments.some((attachment) => attachment.id === id) ? <img key={index} src={url(id)} alt={String(value.attrs?.alt ?? "")} /> : null; }
		if (value.type === "paragraph") return <p key={index}>{children}</p>;
		if (value.type === "blockquote") return <blockquote key={index}>{children}</blockquote>;
		if (value.type === "bulletList") return <ul key={index}>{children}</ul>;
		if (value.type === "orderedList") return <ol key={index}>{children}</ol>;
		if (value.type === "listItem") return <li key={index}>{children}</li>;
		if (value.type === "table") return <table key={index}><tbody>{children}</tbody></table>;
		if (value.type === "tableRow") return <tr key={index}>{children}</tr>;
		if (value.type === "tableCell") return <td key={index}>{children}</td>;
		if (value.type === "tableHeader") return <th key={index}>{children}</th>;
		return <Fragment key={index}>{children}</Fragment>;
	}
	return <div>{parsed.content.map(node)}{attachments.map((attachment) => <p key={attachment.id}><a href={url(attachment.id)} download={attachment.name}>{attachment.name}</a></p>)}</div>;
}
