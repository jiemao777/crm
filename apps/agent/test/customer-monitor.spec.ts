import { expect, test } from "bun:test";
import { validateCustomerMonitorOutput } from "../agent/lib/customer-monitor";

const at = new Date("2026-10-20T00:00:00.000Z");
const facts = {
	companyId: "a",
	accessHash: "x",
	inputHash: "y",
	facts: [
		{
			id: "history:a",
			type: "history",
			at: "2026-10-19T00:00:00.000Z",
			data: { changed: "website" },
		},
	],
};
const signal = {
	category: "PROFILE_CHANGED",
	subgroup: null,
	priority: "NORMAL",
	summary: "资料更新",
	reason: "网站发生变化",
	action: "核对新网址",
	dueAt: null,
	confidence: 0.9,
	evidenceIds: ["history:a"],
};

test("monitor accepts grounded evidence and rejects invented sources, dates and categories", () => {
	expect(
		validateCustomerMonitorOutput({ signals: [signal] }, facts, at).signals,
	).toHaveLength(1);
	for (const signals of [
		[{ ...signal, evidenceIds: ["history:missing"] }],
		[{ ...signal, dueAt: "2026-10-22T00:00:00.000Z" }],
		[{ ...signal, subgroup: "HIGH" }],
		[signal, signal],
	])
		expect(() =>
			validateCustomerMonitorOutput({ signals }, facts, at),
		).toThrow();
	expect(() =>
		validateCustomerMonitorOutput(
			{ signals: [signal] },
			facts,
			new Date("2026-11-20"),
		),
	).toThrow();
});
