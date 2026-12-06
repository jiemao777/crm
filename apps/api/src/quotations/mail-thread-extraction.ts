import { quotationThreadDraft } from "@crm/db/quotation-extraction";
import type { z } from "zod";
import { stripHtml } from "../google/mime";
import { requestQuotationExtraction } from "./quotation-extraction";

export type QuoteMailBody = { id: string; label: string; text: string };
type Draft = z.infer<typeof quotationThreadDraft>;
const normalize = (text: string) => text.replace(/\s+/gu, " ").trim();

export function threadBody(plain: string | null, html: string | null) {
	const text = plain?.trim() || "";
	const rich = stripHtml(html ?? "");
	if (!rich || normalize(text).includes(normalize(rich))) return text;
	if (!text || normalize(rich).includes(normalize(text))) return rich;
	return `${text}\n\n${rich}`;
}

export function locateMailExcerpt(messages: QuoteMailBody[], excerpt: string) {
	const needle = normalize(excerpt);
	return needle
		? messages.find((m) => normalize(m.text).includes(needle))
		: undefined;
}

export function* mailBatches(messages: QuoteMailBody[], limit = 40000) {
	let batch = "";
	for (const message of messages) {
		const header = `${message.label}\n`;
		const capacity = limit - header.length - 2;
		let offset = 0;
		while (offset < message.text.length) {
			const part = message.text.slice(offset, offset + capacity);
			const block = header + part;
			if (batch && batch.length + block.length + 2 > limit) {
				yield batch;
				batch = "";
			}
			batch += (batch ? "\n\n" : "") + block;
			if (offset + part.length >= message.text.length) break;
			offset += part.length - Math.min(1500, Math.floor(capacity / 4));
		}
	}
	if (batch) yield batch;
}

export async function extractMailThread(
	messages: QuoteMailBody[],
	userId: string,
) {
	let draft: Draft | null = null;
	let rejected = false;
	for (const batch of mailBatches(messages)) {
		const prompt: string = draft
			? "Previously verified draft:\n" +
				JSON.stringify(draft) +
				"\nNext correspondence:\n" +
				batch
			: batch;
		if (prompt.length > 96000)
			return { result: null, notice: "往来报价条目较多，未能完成整段提取" };
		const response = await requestQuotationExtraction(
			"email_thread",
			prompt,
			userId,
			quotationThreadDraft,
		);
		if (!response.result) return response;
		const verified = <T extends { excerpt: string }>(rows: T[]) =>
			rows.filter((row) => {
				if (locateMailExcerpt(messages, row.excerpt)) return true;
				rejected = true;
				return false;
			});
		draft = {
			...response.result,
			items: verified(response.result.items),
			terms: verified(response.result.terms),
		};
	}
	return {
		result: draft,
		notice: rejected ? "部分引文无法在邮件中核实，已略过对应条目" : null,
	};
}
