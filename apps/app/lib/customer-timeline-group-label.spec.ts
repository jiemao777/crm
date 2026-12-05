import { expect, test } from "bun:test";
import { customerTimelineGroupLabel } from "./customer-timeline-group-label";

test("timeline labels distinguish recent, calendar months and past years across UI languages", () => {
	for (const language of ["zh", "zh-Hant", "en"] as const) {
		expect(
			customerTimelineGroupLabel(
				{ key: "month:2026-10", label: "recent" },
				language,
			),
		).toBe(language === "en" ? "Recent" : "最近");
		expect(
			customerTimelineGroupLabel(
				{ key: "month:2026-09", label: "09" },
				language,
			),
		).toBe(language === "en" ? "September" : "九月");
		expect(
			customerTimelineGroupLabel({ key: "year:2025", label: "2025" }, language),
		).toBe(language === "en" ? "2025" : "2025年");
	}
});
