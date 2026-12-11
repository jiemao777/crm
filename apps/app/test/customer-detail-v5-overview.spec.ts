import { describe, expect, test } from "bun:test";
import {
	computeCustomerProfileCompleteness,
	computeFollowUpRhythm,
} from "../lib/customer-detail-v5-helpers";

const completeProfile = {
	description: "德国汉堡中高端家居与玻璃餐厨品牌批发商。",
	industry: "家居餐厨",
	purchaseIntent: "HIGH",
	annualPurchaseBand: "100K_500K",
	mainProductCategoryIds: ["glassware"],
	mainProducts: [{ id: "glassware", label: "高硼硅玻璃杯" }],
	productInterest: "350ml 双层杯",
	targetMarkets: "德国、奥地利、瑞士",
	leadSource: "广交会",
};

function daysAgo(days: number): Date {
	const date = new Date();
	date.setDate(date.getDate() - days);
	date.setHours(12, 0, 0, 0);
	return date;
}

describe("computeCustomerProfileCompleteness", () => {
	test("counts every business profile field when the profile is complete", () => {
		expect(computeCustomerProfileCompleteness(completeProfile)).toEqual({
			percent: 100,
			filled: 8,
			total: 8,
			missingLabels: [],
		});
	});

	test("reports missing labels in profile order and rounds the percentage", () => {
		expect(
			computeCustomerProfileCompleteness({
				...completeProfile,
				description: null,
				industry: "   ",
				purchaseIntent: null,
				annualPurchaseBand: null,
				mainProductCategoryIds: [],
				mainProducts: [],
				productInterest: "",
				targetMarkets: null,
			}),
		).toEqual({
			percent: 13,
			filled: 1,
			total: 8,
			missingLabels: [
				"公司简介",
				"所属行业",
				"采购意向",
				"年采购额",
				"主营产品",
				"意向产品",
				"目标市场",
			],
		});
	});

	test("accepts main product selections without category ids", () => {
		const result = computeCustomerProfileCompleteness({
			...completeProfile,
			mainProductCategoryIds: [],
			mainProducts: [{ id: "glassware", label: "高硼硅玻璃杯" }],
		});
		expect(result.filled).toBe(8);
		expect(result.missingLabels).toEqual([]);
	});
});

describe("computeFollowUpRhythm", () => {
	test("shows how long ago the record was created when there is no activity", () => {
		expect(computeFollowUpRhythm(daysAgo(3))).toEqual({
			tone: "warning",
			label: "尚未联系 · 建档 3 天",
		});
	});

	test("marks today's interaction as active", () => {
		expect(computeFollowUpRhythm(daysAgo(30), new Date())).toEqual({
			tone: "active",
			label: "最近互动：今天",
		});
	});

	test("counts recent interaction days", () => {
		expect(computeFollowUpRhythm(daysAgo(30), daysAgo(3))).toEqual({
			tone: "active",
			label: "最近互动：3 天前",
		});
	});

	test("keeps the fourteenth day active and flags the fifteenth day", () => {
		expect(computeFollowUpRhythm(daysAgo(30), daysAgo(14))).toEqual({
			tone: "active",
			label: "最近互动：14 天前",
		});
		expect(computeFollowUpRhythm(daysAgo(30), daysAgo(15))).toEqual({
			tone: "warning",
			label: "已 15 天未跟进",
		});
	});

	test("accepts date objects for both timestamps", () => {
		expect(computeFollowUpRhythm(daysAgo(20), daysAgo(2))).toEqual({
			tone: "active",
			label: "最近互动：2 天前",
		});
	});
});
