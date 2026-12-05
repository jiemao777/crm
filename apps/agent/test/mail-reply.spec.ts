import { expect, test } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import { generateCrmReply } from "../agent/lib/mail-assist";

const input = {
	language: "en",
	instruction: "",
	context: JSON.stringify({
		selectedEmail: {
			subject: "Amber jars",
			body: "Please quote 317 amber glass jars with cork lids and share carton dimensions. Price and delivery date are unconfirmed.",
		},
	}),
} as const;
const opening =
	"Thank you for your inquiry about 317 amber glass jars with cork lids.";
const answer =
	"The carton dimensions, price, and delivery date are still to be confirmed.";
const complete = { opening, response: [answer] };
const courtesyOnly = {
	opening: "Hello Casey,",
	response: ["Thank you for getting in touch."],
};

function response(value: unknown, reason: "stop" | "length" = "stop") {
	return {
		content: [{ type: "text" as const, text: JSON.stringify(value) }],
		finishReason: { unified: reason, raw: reason },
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

test("uses the selected inquiry to produce a complete default reply with no instructions", async () => {
	const model = new MockLanguageModelV4({ doGenerate: response(complete) });
	const result = await generateCrmReply(input, (generate) => generate(model));
	expect(result.body).toBe(`${opening}\n\n${answer}`);
	expect(result.totalUsage.inputTokens).toBe(30);
	expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).toContain(
		"Please quote 317 amber glass jars",
	);
	expect(model.doGenerateCalls).toHaveLength(1);
});

test("replaces a legacy greeting-only reply with a full draft", async () => {
	const model = new MockLanguageModelV4({
		doGenerate: [
			response({ subject: "Amber jars", body: "Hello Casey," }),
			response(complete),
		],
	});
	const result = await generateCrmReply(input, (generate) => generate(model));
	expect(result.body).toBe(`${opening}\n\n${answer}`);
	expect(model.doGenerateCalls).toHaveLength(2);
});

test.each([
	[
		"en",
		"Regarding your quotation request for 317 amber glass jars with cork lids:",
		answer,
	],
	[
		"zh",
		"关于您询价的 317 个带软木盖的琥珀色玻璃罐：",
		"外箱尺寸、价格和交期仍待确认。",
	],
] as const)(
	"retains a substantive %s lead-in before a complete answer without regenerating",
	async (language, lead, paragraph) => {
		const model = new MockLanguageModelV4({
			doGenerate: response({ opening: lead, response: [paragraph] }),
		});
		const result = await generateCrmReply({ ...input, language }, (generate) =>
			generate(model),
		);
		expect(result.body).toBe(`${lead}\n\n${paragraph}`);
		expect(model.doGenerateCalls).toHaveLength(1);
	},
);

test.each([
	{ opening: "Hello Casey:", response: [answer] },
	{ opening, response: ["Regarding the price and lead time:"] },
])("rejects a salutation or an unanswered lead-in", async (draft) => {
	const model = new MockLanguageModelV4({ doGenerate: response(draft) });
	await expect(
		generateCrmReply(input, (generate) => generate(model)),
	).rejects.toThrow("incomplete");
});

test("retries an apparently structured reply when generation stops at the token limit", async () => {
	const model = new MockLanguageModelV4({
		doGenerate: [response(complete, "length"), response(complete)],
	});
	expect(
		(await generateCrmReply(input, (generate) => generate(model))).body,
	).toBe(`${opening}\n\n${answer}`);
	expect(model.doGenerateCalls).toHaveLength(2);
});

test("does not accept a second draft consisting only of courtesy or an unfinished response", async () => {
	const model = new MockLanguageModelV4({
		doGenerate: [
			response(courtesyOnly),
			response({ opening, response: ["The carton dimensions and"] }),
		],
	});
	await expect(
		generateCrmReply(input, (generate) => generate(model)),
	).rejects.toThrow("incomplete");
	expect(model.doGenerateCalls).toHaveLength(2);
});

test("rejects a bare greeting followed by multiple empty courtesies", async () => {
	const model = new MockLanguageModelV4({
		doGenerate: response({
			opening: "Hello!",
			response: ["Thank you for your email. Thanks for getting in touch."],
		}),
	});
	await expect(
		generateCrmReply(input, (generate) => generate(model)),
	).rejects.toThrow("incomplete");
	expect(model.doGenerateCalls).toHaveLength(2);
});
