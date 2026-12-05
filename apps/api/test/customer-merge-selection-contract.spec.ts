import { expect, test } from "bun:test";
import {
	companyMergeBatchInput,
	companyMergeBatchPreviewInput,
} from "../src/companies/companies.contracts";

const selection = { keepId: "keep", mergeIds: ["other"] };
const input = {
	...selection,
	expected: [
		{ companyId: "keep", updatedAt: "2026-10-01T00:00:00Z" },
		{ companyId: "other", updatedAt: "2026-10-01T00:00:00Z" },
	],
	fields: [{ field: "description", sourceId: "other" }],
};

test("manual candidates retain strict preview bounds and prohibit self selection", () => {
	expect(companyMergeBatchPreviewInput.safeParse(selection).success).toBe(true);
	for (const mergeIds of [
		[],
		["keep"],
		["other", "other"],
		Array.from({ length: 100 }, (_, i) => String(i)),
	])
		expect(
			companyMergeBatchPreviewInput.safeParse({ keepId: "keep", mergeIds })
				.success,
		).toBe(false);
});

test("merge confirmation requires exact snapshots and valid selected field sources", () => {
	expect(companyMergeBatchInput.safeParse(input).success).toBe(true);
	for (const invalid of [
		{ ...input, expected: input.expected.slice(0, 1) },
		{ ...input, expected: [input.expected[0], input.expected[0]] },
		{ ...input, fields: [{ field: "description", sourceId: "outsider" }] },
		{ ...input, fields: [input.fields[0], input.fields[0]] },
		{ ...input, bypassPermissions: true },
	])
		expect(companyMergeBatchInput.safeParse(invalid).success).toBe(false);
});
