import { expect, test } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import { generateFollowup } from "../agent/lib/mail-assist";

const title = "内部跟进记录（供代表审核）";
const input = {
	language: "zh",
	instruction: "整理这封邮件的跟进事项。",
	context:
		"Please quote 317 amber glass jars. Price and delivery are unconfirmed.",
} as const;

function providerResponse(value: unknown) {
	return new MockLanguageModelV4({
		doGenerate: {
			content: [{ type: "text", text: JSON.stringify(value) }],
			finishReason: { unified: "stop", raw: "stop" },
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
		},
	});
}

test("rejects the original title-only reply in the legacy draft shape", async () => {
	await expect(
		generateFollowup(providerResponse({ subject: "", body: title }), input, 0),
	).rejects.toThrow();
});

test("rejects a title passed off as the only fact in structured output", async () => {
	const model = providerResponse({
		facts: [title],
		nextActions: [],
		toConfirm: [],
	});
	await expect(generateFollowup(model, input, 0)).rejects.toThrow();
});

test("formats a complete and editable follow-up while retaining the exact quantity", async () => {
	const model = providerResponse({
		facts: ["客户询价 317 个琥珀色玻璃罐。"],
		nextActions: ["核实包装规格。"],
		toConfirm: ["报价和交期待确认。"],
	});
	const result = await generateFollowup(model, input, 0);
	expect(result.body).toBe(
		"已确认事实\n- 客户询价 317 个琥珀色玻璃罐。\n\n后续待办\n- 核实包装规格。\n\n待确认\n- 报价和交期待确认。",
	);
	expect(result.totalUsage.inputTokens).toBe(30);
});

test("supplies the missing pending price from the selected email", async () => {
	const result = await generateFollowup(
		providerResponse({
			facts: ["客户询价 317 个琥珀色玻璃罐。"],
			nextActions: ["核实外箱尺寸。"],
			toConfirm: ["交期待确认。"],
		}),
		{
			...input,
			context: JSON.stringify({
				selectedEmail: {
					body: "Could you quote 317 amber glass jars? We have not confirmed a delivery date or a price.",
				},
			}),
		},
		0,
	);
	expect(result.body.split("\n\n").at(-1)).toBe(
		"待确认\n- 交期待确认。\n- 报价待确认。",
	);
});

test("does not mark a confirmed price or an older activity as pending", async () => {
	const result = await generateFollowup(
		providerResponse({
			facts: ["The buyer asked about packaging."],
			nextActions: [],
			toConfirm: [],
		}),
		{
			...input,
			language: "en",
			context: JSON.stringify({
				recentActivity: [
					{
						body: "The price is confirmed, but the delivery date has not yet been confirmed.",
					},
					{ body: "Price and delivery date are unconfirmed." },
				],
			}),
		},
		0,
	);
	expect(result.body.split("\n\n").at(-1)).toBe(
		"To verify\n- Delivery timing is pending confirmation.",
	);
});
