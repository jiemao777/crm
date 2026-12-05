import { describe, expect, it, spyOn } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import { bilingualLead } from "../../app/test/fixtures/bilingual-lead";
import {
	extractLead,
	productRangeFromMentions,
} from "../agent/lib/lead-extract";
import * as selection from "../agent/lib/model";

it("accepts a slow OpenCode extraction and requests low reasoning for Flash", async () => {
	const lead = {
		name: "Example Buyer",
		domain: "",
		email: null,
		personName: null,
		phone: null,
		leadSource: null,
		productInterest: null,
		country: null,
		targetMarket: null,
		uncertain: [],
		productMentions: [],
		confirmedInquiryProductIds: [],
	};
	const model = new MockLanguageModelV4({
		provider: "crm.opencode.chat",
		modelId: "deepseek-v4.1-flash",
		doGenerate: async ({ abortSignal }) => {
			abortSignal?.throwIfAborted();
			return {
				content: [{ type: "text", text: JSON.stringify(lead) }],
				finishReason: { unified: "stop", raw: "stop" },
				usage: {
					inputTokens: {
						total: 12,
						noCache: 12,
						cacheRead: undefined,
						cacheWrite: undefined,
					},
					outputTokens: { total: 20, text: 20, reasoning: undefined },
				},
				warnings: [],
			};
		},
	});
	const active = spyOn(selection, "activeModel").mockResolvedValue(model);
	const deadline = spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
		ms <= 50_000
			? AbortSignal.abort(
					new DOMException("50 seconds elapsed", "TimeoutError"),
				)
			: new AbortController().signal,
	);
	try {
		expect((await extractLead("Company: Example Buyer")).name).toBe(lead.name);
		expect(model.doGenerateCalls).toHaveLength(1);
		expect(model.doGenerateCalls[0]?.reasoning).toBe("low");
	} finally {
		deadline.mockRestore();
		active.mockRestore();
	}
});

describe("product range from inquiry text", () => {
	it("keeps the 500 mL product from the bilingual inquiry when every model product field is missing", () => {
		expect(productRangeFromMentions(bilingualLead, [], null)).toBe(
			"500 mL amber glass jars",
		);
	});

	it("recovers a capacity written directly in a quote request", () => {
		expect(
			productRangeFromMentions(
				"Could you quote 320 mL ceramic mugs?",
				[],
				null,
			),
		).toBe("320 mL ceramic mugs");
	});

	it("does not fill a measured product that the buyer did not request", () => {
		expect(
			productRangeFromMentions(
				"We would like to purchase amber glass jars. Your catalog lists 500 mL ceramic mugs.",
				[],
				null,
			),
		).toBeNull();
	});

	it("grounds an explicit purchase request when a bilingual lead has no verbatim model mention", () => {
		const lead =
			"We would like to purchase 600 amber glass jars. 我们需要的是 500 mL amber glass jars，外箱尺寸另列。";
		expect(productRangeFromMentions(lead, [], "琥珀色玻璃罐", [1])).toContain(
			"500 mL amber glass jars",
		);
		expect(productRangeFromMentions(lead, [], "琥珀色玻璃罐", [])).toBe(
			"500 mL amber glass jars",
		);
	});

	it("uses distinct product names from a request without a field label", () => {
		const inquiry =
			"Could you quote 500 double-wall glass mugs and 200 borosilicate glass storage jars?";
		expect(
			productRangeFromMentions(inquiry, [
				"double-wall glass mugs",
				"borosilicate glass storage jars",
				"DOUBLE-WALL GLASS MUGS",
				"glass pitchers",
			]),
		).toBe("double-wall glass mugs; borosilicate glass storage jars");
	});

	it("keeps products named in Chinese inquiry prose", () => {
		expect(
			productRangeFromMentions("请报一下双层玻璃杯和高硼硅玻璃储物罐的价格。", [
				"双层玻璃杯",
				"高硼硅玻璃储物罐",
			]),
		).toBe("双层玻璃杯; 高硼硅玻璃储物罐");
	});

	it("leaves the range empty for a generic request with no named product", () => {
		const inquiry =
			"Company: Aster Vale Glass Supply\nCould you send a quote and catalog?";
		expect(productRangeFromMentions(inquiry, [])).toBeNull();
		expect(productRangeFromMentions(inquiry, ["Glass", "mugs"])).toBeNull();
	});

	it("recognizes labeled fields and request prose following company details", () => {
		expect(
			productRangeFromMentions(
				"Company: Aster Vale Glass Supply. Please quote glass mugs.\nProduct range: Storage jars",
				["glass mugs", "Storage jars"],
			),
		).toBe("glass mugs; Storage jars");
	});

	it("restores the written capacity when the model only returns the product name", () => {
		expect(
			productRangeFromMentions(
				"Could you quote 100 units of 750 mL cobalt-blue glass bottles with cork lids?",
				["cobalt-blue glass bottles with cork lids"],
			),
		).toBe("750 mL cobalt-blue glass bottles with cork lids");
	});

	it("recovers an explicitly specified product when the model only returns product interest", () => {
		const product = "750 mL cobalt-blue glass bottles with cork lids";
		const inquiry = `Could you quote ${product}?`;
		for (const interest of [
			product,
			`The customer is interested in a quote for ${product}.`,
		])
			expect(productRangeFromMentions(inquiry, [], interest)).toBe(product);
		const translated = "客户想询价带软木盖的 750 mL 钴蓝色玻璃瓶。";
		expect(productRangeFromMentions(inquiry, [], translated)).toBe(product);
		expect(productRangeFromMentions(inquiry, [], translated, [1])).toBe(
			product,
		);
	});

	it("recovers the explicit unmeasured product when the model confirms the numbered inquiry", () => {
		const inquiry = "Could you quote red glazed ceramic mugs?";
		expect(productRangeFromMentions(inquiry, [], null)).toBeNull();
		expect(productRangeFromMentions(inquiry, ["red glazed ceramic mugs"])).toBe(
			"red glazed ceramic mugs",
		);
		expect(
			productRangeFromMentions(inquiry, [], "客户想询价陶瓷杯。", [1]),
		).toBe("red glazed ceramic mugs");
	});

	it("leaves product range empty when generic requests lack product evidence", () => {
		for (const request of [
			"Please quote as discussed.",
			"Could you quote your best offer?",
			"请报价，谢谢。",
			"Please quote the same as last time.",
		])
			expect(productRangeFromMentions(request, [], null)).toBeNull();
	});

	it("uses only selected in-range candidate IDs and ignores duplicates", () => {
		const inquiry = "Please quote as discussed.\nCould you quote ceramic mugs?";
		expect(productRangeFromMentions(inquiry, [], null, [-1, 0, 99])).toBeNull();
		expect(productRangeFromMentions(inquiry, [], null, [2, 2, 99])).toBe(
			"ceramic mugs",
		);
	});

	it("requires a separately extracted phrase if a candidate contains a price or additional order quantity", () => {
		for (const inquiry of [
			"Could you quote vacuum pumps below $250?",
			"Please quote vacuum pumps before September 15.",
			"Could you quote 100 vacuum pumps and 25 replacement seals?",
		]) {
			expect(productRangeFromMentions(inquiry, [], null, [1])).toBeNull();
			expect(productRangeFromMentions(inquiry, ["vacuum pumps"])).toBe(
				"vacuum pumps",
			);
		}
	});

	it("leaves catalog, shipping, and general quote requests empty", () => {
		for (const [inquiry, mention] of [
			["Please send a catalog.", "a catalog"],
			["Please send the catalog: any edition is fine.", "catalog:"],
			["Could you quote your full catalog and provide terms?", "catalog"],
			["Could you quote shipping to Canada?", "shipping to Canada"],
			["Please quote product prices.", "prices"],
			["Catalog: cobalt-blue glass bottles and ceramic mugs.", "ceramic mugs"],
			["请提供贵司的产品目录：陶瓷杯、玻璃罐。", "陶瓷杯"],
		]) {
			expect(productRangeFromMentions(inquiry, [], null)).toBeNull();
			expect(productRangeFromMentions(inquiry, [mention], mention)).toBeNull();
		}
	});

	it("keeps a literal item but does not copy specifications absent from the source", () => {
		expect(
			productRangeFromMentions(
				"Please quote clear glass bottles.",
				[],
				"750 mL clear glass bottles",
				[1],
			),
		).toBe("clear glass bottles");
	});

	it("retains only the named item and its original specifications in a literal inquiry", () => {
		expect(
			productRangeFromMentions(
				"Please quote 100 units of double-wall vacuum pumps (model VP-12, size 12 × 8 cm) for delivery to Canada.",
				[],
				null,
				[1],
			),
		).toBe("double-wall vacuum pumps (model VP-12, size 12 × 8 cm)");
		expect(
			productRangeFromMentions(
				"请报一下500个陶瓷杯的价格。\n容量：750 mL",
				["ceramic mugs"],
				null,
				[1],
			),
		).toBe("陶瓷杯, 容量:750 mL");
	});

	it("keeps the dimension and model with the product and skips the outer carton size", () => {
		expect(
			productRangeFromMentions(
				"Please quote amber jars (model AJ-450, size 12 × 8 cm). Outer carton: 40 × 30 cm.",
				["amber jars"],
			),
		).toBe("amber jars (model AJ-450, size 12 × 8 cm)");
	});

	it("associates specifications with the right products in the same sentence", () => {
		expect(
			productRangeFromMentions(
				"Could you quote 750 mL blue bottles, 250 mL clear jars, and red mugs model RM-12?",
				["blue bottles", "clear jars", "red mugs"],
			),
		).toBe("750 mL blue bottles; 250 mL clear jars; red mugs model RM-12");
	});

	it("keeps a preceding product's parenthesized specifications apart from the next product's capacity", () => {
		expect(
			productRangeFromMentions(
				"Please quote glass bottles (size 25 cm), 250 mL red jars.",
				["glass bottles", "red jars"],
			),
		).toBe("glass bottles (size 25 cm); 250 mL red jars");
	});

	it("reads labeled specifications immediately below a single product", () => {
		expect(
			productRangeFromMentions(
				"请报价玻璃储物罐\n容量：１．２ L\n尺寸：15×9厘米\n型号：GC-210\n数量：200件",
				["玻璃储物罐"],
			),
		).toBe("玻璃储物罐, 容量:1.2 L, 尺寸:15×9厘米, 型号:GC-210");
	});

	it("keeps the product when the model prepends an unwritten capacity", () => {
		expect(
			productRangeFromMentions(
				"Can you quote 750 glass bottles? Our shipping carton is 50 cm long.",
				["750 mL glass bottles"],
			),
		).toBe("glass bottles");
	});

	it("keeps plain products plain when quantities, prices and phone numbers are present", () => {
		expect(
			productRangeFromMentions(
				"Company: Blue Glass Ltd\nPhone: +1 514 555 0147\nPlease quote 200 glass jars for USD 500. Carton height is 20 cm.",
				["glass jars"],
			),
		).toBe("glass jars");
	});

	it("keeps product variants and accepts an explicitly labeled letter-only model", () => {
		expect(
			productRangeFromMentions(
				"Quote 100 × 750 mL glass bottles and 200 × 250 mL glass bottles (Model No. AJ-450). Also quote ceramic mugs (Model: AB).",
				["glass bottles", "ceramic mugs"],
			),
		).toBe(
			"750 mL glass bottles; 250 mL glass bottles (Model No. AJ-450); ceramic mugs (Model: AB)",
		);
	});

	it("preserves a labeled measurement without inventing its unit", () => {
		expect(
			productRangeFromMentions("请报价玻璃瓶，直径：85。", ["玻璃瓶"]),
		).toBe("玻璃瓶,直径:85");
	});
});
