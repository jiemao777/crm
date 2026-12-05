import { expect, test } from "bun:test";
import { websiteInquiryOverdueCutoff } from "../src/mail/website-inquiry.service";

test("the overdue cutoff includes the assignment exactly 24 hours ago", () => {
	const now = new Date("2026-12-01T08:00:00.001Z");
	expect(websiteInquiryOverdueCutoff(now, 24)).toEqual(
		new Date("2026-11-30T08:00:00.001Z"),
	);
});
