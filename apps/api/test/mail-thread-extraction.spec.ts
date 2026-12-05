import { expect, test } from "bun:test";
import {
	locateMailExcerpt,
	mailBatches,
	threadBody,
} from "../src/quotations/mail-thread-extraction";

test("thread extraction preserves evidence across long messages and HTML-only quoted replies", () => {
	const plain = "Please proceed.";
	const rich =
		"<div>Please proceed.</div><blockquote>2 sets, USD 80.</blockquote>";
	const original = threadBody(plain, rich);
	expect(original.match(/Please proceed/g)).toHaveLength(1);
	expect(original).toContain("2 sets, USD 80.");
	const messages = [
		{
			id: "offer",
			label: "Offer",
			text: "A".repeat(51000) + " original offer",
		},
		{ id: "confirmation", label: "Confirmation", text: original },
	];
	const chunks = [...mailBatches(messages)];
	expect(chunks.length).toBeGreaterThan(1);
	expect(chunks.every((chunk) => chunk.length <= 40000)).toBe(true);
	expect(chunks.at(-1)).toContain("2 sets, USD 80.");
	expect(chunks.join("")).toContain("original offer");
	expect(locateMailExcerpt(messages, "2 sets,\n USD 80.")?.id).toBe(
		"confirmation",
	);
	expect(
		locateMailExcerpt(messages, "original offer Please proceed."),
	).toBeUndefined();
});
