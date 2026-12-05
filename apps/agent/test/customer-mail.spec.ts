import { expect, spyOn, test } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import { assistMail } from "../agent/lib/mail-assist";
import * as selection from "../agent/lib/model";

const inquiry =
	"客户确认本次询价为 482 个绿色陶瓷杯，要求在下一封回复中提供外盒尺寸。双方尚未确认单价和交期。";
const noQuantity = "客户询价绿色陶瓷杯，尚未提供数量。";
const complete = {
	subject: "Green ceramic mugs inquiry",
	body: "Thank you for your inquiry about 482 green ceramic mugs. We will confirm the box dimensions, pricing, and lead time.",
	productReferences: [{ source: "绿色陶瓷杯", wording: "green ceramic mugs" }],
};

function response(draft: unknown) {
	return {
		content: [{ type: "text" as const, text: JSON.stringify(draft) }],
		finishReason: { unified: "stop" as const, raw: "stop" },
		usage: {
			inputTokens: {
				total: 30,
				noCache: 30,
				cacheRead: undefined,
				cacheWrite: undefined,
			},
			outputTokens: { total: 20, text: 20, reasoning: undefined },
		},
		warnings: [],
	};
}

async function draftFromRecord(body: string, drafts: unknown[]) {
	const queue = [...drafts];
	const model = new MockLanguageModelV4({
		doGenerate: async () => {
			const draft = queue.shift();
			if (draft instanceof Error) throw draft;
			return response(draft);
		},
	});
	const active = spyOn(selection, "activeModel").mockResolvedValue(model);
	try {
		const draft = await assistMail({
			action: "mail",
			instruction: " ",
			language: "en",
			subject: "",
			body: "",
			context: JSON.stringify({
				company: { name: "Cedar Review" },
				recentActivity: [
					{
						type: "EMAIL",
						occurredAt: "2026-11-29T15:22:54.697Z",
						subject: "Follow-up",
						body,
					},
				],
			}),
		});
		return { draft, calls: model.doGenerateCalls };
	} finally {
		active.mockRestore();
	}
}

test("repairs a customer mail draft that omitted 482 despite naming the product", async () => {
	const { draft, calls } = await draftFromRecord(inquiry, [
		{ ...complete, body: complete.body.replace("482 ", "") },
		complete,
	]);
	expect(draft.body).toBe(complete.body);
	expect(calls).toHaveLength(2);
});

test("keeps internal timeline dates out of the customer mail model prompt", async () => {
	const { calls } = await draftFromRecord(inquiry, [complete]);
	const prompt = JSON.stringify(
		calls[0]?.prompt.filter(({ role }) => role === "user"),
	);
	expect(prompt).toContain(inquiry);
	expect(prompt).not.toContain("occurredAt");
	expect(prompt).not.toContain("2026-11-29");
});

test("returns a source-backed draft when both generated versions fail verification", async () => {
	const { draft, calls } = await draftFromRecord(inquiry, [
		{
			...complete,
			body: `Following your inquiry on November 29, 2026: ${complete.body}`,
		},
		{
			...complete,
			productReferences: [
				{ source: "recentActivity[0].body", wording: "green ceramic mugs" },
			],
		},
	]);
	expect(calls).toHaveLength(2);
	expect(draft.body).toContain("482 个 绿色陶瓷杯");
	expect(draft.body).toContain("packaging dimensions");
	expect(draft.body).toContain(
		"pricing and lead time details are pending confirmation",
	);
	expect(draft.body).not.toContain("2026");
	expect(draft.body).not.toContain("recentActivity");
	expect(draft.needsReview).toBe(true);
});

test("keeps a named product while rejecting a guessed quantity", async () => {
	const withoutQuantity = {
		...complete,
		body: "Thank you for asking about green ceramic mugs. Could you confirm the quantity you need?",
	};
	const { draft, calls } = await draftFromRecord(noQuantity, [
		complete,
		withoutQuantity,
	]);
	expect(draft.body).toBe(withoutQuantity.body);
	expect(calls).toHaveLength(2);
});

test("does not add an empty counted inquiry to a product-only model request", async () => {
	const productOnly = {
		...complete,
		body: "Could you confirm the quantity you need for the green ceramic mugs?",
	};
	const { draft, calls } = await draftFromRecord(
		"客户询价绿色陶瓷杯，希望先了解外盒尺寸，订单数量尚未提供。",
		[productOnly],
	);
	expect(draft.body).toBe(productOnly.body);
	expect(calls).toHaveLength(1);
	expect(
		JSON.stringify(calls[0]?.prompt.filter(({ role }) => role === "user")),
	).not.toContain("explicitInquiry");
});

test("rejects ungrounded product references when the source names no product", async () => {
	const generic = {
		subject: "Your inquiry",
		body: "Could you confirm which products you need and the requested quantities?",
		productReferences: [],
	};
	const { draft, calls } = await draftFromRecord("客户想了解采购流程。", [
		{ ...complete, body: complete.body.replace("482 ", "") },
		generic,
	]);
	expect(draft.body).toBe(generic.body);
	expect(calls).toHaveLength(2);
});

test("retains an exact quantity and asks for the missing product", async () => {
	const generic = {
		subject: "Your inquiry",
		body: "Thank you for your inquiry. Could you confirm which product you need?",
		productReferences: [],
	};
	const withQuantity = {
		...generic,
		body: "Thank you for your inquiry for 482 units. Could you confirm which product you need?",
	};
	const { draft, calls } = await draftFromRecord(
		"客户表示本次需要 482 个，尚未说明具体产品。",
		[generic, withQuantity],
	);
	expect(draft.body).toBe(withQuantity.body);
	expect(calls).toHaveLength(2);
});

const twoProducts =
	"客户确认本次询价为 36 箱 250 毫升琥珀色玻璃瓶和 79 套 560 毫升蓝色陶瓷杯，想确认包装规格。";
const twoProductDraft = {
	subject: "Glass bottles and ceramic cups inquiry",
	body: "Thank you for asking about 36 cartons of 250 mL amber glass bottles and 79 sets of 560 mL blue ceramic cups. Pricing and lead time are to be confirmed.",
	productReferences: [
		{
			source: "250 毫升琥珀色玻璃瓶",
			wording: "amber glass bottles",
		},
		{
			source: "560 毫升蓝色陶瓷杯",
			wording: "blue ceramic cups",
		},
	],
};

test("accepts product-first item lines with capacities before quantities", async () => {
	const productFirst = {
		...twoProductDraft,
		body: "Amber glass bottles (250 mL): 36 cartons.\nBlue ceramic cups (560 mL): 79 sets.\nPricing and lead time are to be confirmed.",
	};
	const { draft, calls } = await draftFromRecord(twoProducts, [productFirst]);
	expect(draft.body).toBe(productFirst.body);
	expect(calls).toHaveLength(1);
});

test("restores line breaks when the model puts several inquiry bullets in one line", async () => {
	const drafts = {
		...twoProductDraft,
		body: "Hello, thank you for your inquiry. Here are the items: - 36 boxes of 250 ml amber glass bottles - 79 sets of 560 ml blue ceramic cups Please confirm which packaging dimensions you need.",
	};
	const { draft, calls } = await draftFromRecord(twoProducts, [drafts]);
	expect(draft.body).toContain(
		"Here are the items:\n- 36 boxes of 250 ml amber glass bottles\n- 79 sets of 560 ml blue ceramic cups",
	);
	expect(calls).toHaveLength(1);
});

test("retries a multi-product inquiry when the first provider attempt times out", async () => {
	const { draft, calls } = await draftFromRecord(twoProducts, [
		new DOMException("The operation timed out.", "TimeoutError"),
		twoProductDraft,
	]);
	expect(draft.body).toBe(twoProductDraft.body);
	expect(calls).toHaveLength(2);
});

test("keeps multi-product facts reviewable after both provider attempts time out", async () => {
	const { draft, calls } = await draftFromRecord(twoProducts, [
		new DOMException("The operation timed out.", "TimeoutError"),
		new DOMException("The operation timed out.", "TimeoutError"),
	]);
	expect(calls).toHaveLength(2);
	expect(draft.body).toContain("- 36 箱 250 毫升琥珀色玻璃瓶");
	expect(draft.body).toContain("- 79 套 560 毫升蓝色陶瓷杯");
	expect(draft.body).toContain(
		"pricing and lead time details are pending confirmation",
	);
	expect(draft.needsReview).toBe(true);
});

test("preserves source details when a completed response has an invalid schema", async () => {
	const { draft, calls } = await draftFromRecord(twoProducts, [
		{ subject: "Missing body" },
	]);
	expect(draft.body).toContain("- 36 箱 250 毫升琥珀色玻璃瓶");
	expect(draft.body).toContain("- 79 套 560 毫升蓝色陶瓷杯");
	expect(calls).toHaveLength(1);
});

test.each([
	"36 cartons of 560 mL amber glass bottles and 79 sets of 250 mL blue ceramic cups",
	"79 sets of 250 mL amber glass bottles and 36 cartons of 560 mL blue ceramic cups",
	"36 sets of 250 mL amber glass bottles and 79 cartons of 560 mL blue ceramic cups",
	"36 cartons of 250 L amber glass bottles and 79 sets of 560 mL blue ceramic cups",
	"36 cartons of 250 mL amber glass bottles",
	"36 cartons of 250 mL amber glass bottles and 79 sets of 560 mL blue ceramic cups. The price is $36",
	"36 cartons of 250 mL amber glass bottles and 79 sets of 560 mL blue ceramic cups. Delivery takes 36 days",
])(
	"uses source details when a multi-product draft is incorrect: %s",
	async (incorrect) => {
		const { draft, calls } = await draftFromRecord(twoProducts, [
			{ ...twoProductDraft, body: `${incorrect}.` },
		]);
		expect(draft.body).toContain("- 36 箱 250 毫升琥珀色玻璃瓶");
		expect(draft.body).toContain("- 79 套 560 毫升蓝色陶瓷杯");
		expect(draft.body).toContain(
			"pricing and lead time details are pending confirmation",
		);
		expect(draft.body).not.toContain(incorrect);
		expect(draft.needsReview).toBe(true);
		expect(calls).toHaveLength(1);
	},
);
