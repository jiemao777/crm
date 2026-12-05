import { describe, expect, it } from "bun:test";
import { mailImportListPageInput } from "../src/mail-import/mail-import.contracts";
import {
	importHistoryCursor,
	parseImportHistoryCursor,
} from "../src/mail-import/mail-import-history";

describe("import history cursor boundaries", () => {
	it("preserves milliseconds and the ID tie breaker for a canonical cursor", () => {
		const job = {
			id: "job-106",
			createdAt: new Date("2026-10-08T00:00:00.123Z"),
		};
		expect(parseImportHistoryCursor(importHistoryCursor(job))).toEqual(job);
	});
	it("rejects malformed, normalized and ambiguous cursors instead of treating them as first-page requests", () => {
		for (const value of [
			"",
			"job-106",
			"2026-02-30T00:00:00.000Z|job-a",
			"2026-10-08|job-a",
			"2026-10-08T00:00:00Z|job-a",
			"2026-10-08T00:00:00.000Z|",
			"2026-10-08T00:00:00.000Z|job-a|extra",
			"2026-10-08T00:00:00.000Z|job a",
			`2026-10-08T00:00:00.000Z|${"a".repeat(101)}`,
		])
			expect(parseImportHistoryCursor(value)).toBeUndefined();
	});
	it("defaults to twenty jobs and bounds explicit page sizes", () => {
		expect(mailImportListPageInput.parse({})).toEqual({ limit: 20 });
		for (const limit of [0, 101, 1.5, -1])
			expect(mailImportListPageInput.safeParse({ limit }).success).toBe(false);
		for (const limit of [1, 20, 100])
			expect(mailImportListPageInput.parse({ limit }).limit).toBe(limit);
		expect(
			mailImportListPageInput.safeParse({ cursor: "a".repeat(201) }).success,
		).toBe(false);
	});
});
