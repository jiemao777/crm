import { expect, test } from "bun:test";
import { withHistoricalChoice } from "../components/partner-profile-form";
test("编辑时保留旧物流类型、国家、币种及贸易术语", () => {
	for (const old of ["专线运输", "原国家", "旧币种", "历史术语"]) {
		const choices = [{ value: "其他", label: "其他" }];
		expect(withHistoricalChoice(choices, old)).toEqual([
			...choices,
			{ value: old, label: old },
		]);
		expect(withHistoricalChoice(choices, "其他")).toEqual(choices);
	}
});
