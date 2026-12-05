import { describe, expect, it } from "bun:test";
import type {
	AgentProviderProtocol,
	AgentProviderRuntimeConfig,
} from "@crm/db/agent-provider";
import { generateText } from "ai";
import {
	modelForProvider,
	verifyModelProvider,
} from "../agent/lib/model-provider";

function config(
	protocol: AgentProviderProtocol,
	apiKey: string | null = "test-key",
): AgentProviderRuntimeConfig {
	return {
		kind: "custom",
		protocol,
		baseUrl: "https://provider.example/v1",
		apiKey,
		modelId: `model-${protocol}`,
		contextWindowTokens: 128_000,
	};
}

describe("Agent model provider adapters", () => {
	it.each([
		"gateway",
		"openai-chat",
		"openai-responses",
		"anthropic-messages",
		"google-generative-ai",
	] as const)("builds the %s adapter", (protocol) => {
		const model = modelForProvider(config(protocol));
		expect(model.modelId).toBe(`model-${protocol}`);
		expect(model.provider.length).toBeGreaterThan(0);
	});

	it("allows a keyless OpenAI-compatible local provider", () => {
		const model = modelForProvider(config("openai-chat", null));
		expect(model.modelId).toBe("model-openai-chat");
	});

	it.each(["gateway", "anthropic-messages", "google-generative-ai"] as const)(
		"requires credentials for %s",
		(protocol) => {
			expect(() => modelForProvider(config(protocol, null))).toThrow(
				"requires an API key",
			);
		},
	);
});

describe("verifyModelProvider", () => {
	const toolCallResponse = {
		id: "chatcmpl-test",
		object: "chat.completion",
		created: 0,
		model: "thinking-model",
		choices: [
			{
				index: 0,
				message: {
					role: "assistant",
					content: null,
					tool_calls: [
						{
							id: "call_1",
							type: "function",
							function: { name: "provider_test", arguments: "{}" },
						},
					],
				},
				finish_reason: "tool_calls",
			},
		],
		usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
	};

	function providerConfig(baseUrl: string): AgentProviderRuntimeConfig {
		return {
			kind: "custom",
			protocol: "openai-chat",
			baseUrl,
			apiKey: "test-key",
			modelId: "thinking-model",
			contextWindowTokens: 128_000,
		};
	}

	it("sends one OpenCode Go session ID for both tool-call probes", async () => {
		const originalFetch = globalThis.fetch;
		const sessions: (string | null)[] = [];
		globalThis.fetch = (async (url, init) => {
			const request = new Request(url, init);
			sessions.push(request.headers.get("x-opencode-session"));
			expect(request.headers.get("user-agent")).toContain("AIcrm-Agent/1.0");
			return sessions.length === 1
				? Response.json(
						{
							error: {
								message: "Thinking mode does not support this tool_choice",
							},
						},
						{ status: 400 },
					)
				: Response.json(toolCallResponse);
		}) as typeof fetch;
		try {
			expect(
				await verifyModelProvider(
					providerConfig("https://opencode.ai/zen/go/v1"),
				),
			).toEqual({ outcome: "valid" });
			expect(sessions).toHaveLength(2);
			expect(sessions[0]).toMatch(/^ses_[a-f0-9]{32}$/);
			expect(sessions[1]).toBe(sessions[0]);
		} finally {
			globalThis.fetch = originalFetch;
		}
	});

	it("keeps the OpenCode Go routing ID stable only for the same conversation", async () => {
		const originalFetch = globalThis.fetch;
		const sessions: (string | null)[] = [];
		globalThis.fetch = (async (url, init) => {
			const request = new Request(url, init);
			sessions.push(request.headers.get("x-opencode-session"));
			return Response.json({
				...toolCallResponse,
				choices: [
					{
						index: 0,
						message: { role: "assistant", content: "OK" },
						finish_reason: "stop",
					},
				],
			});
		}) as typeof fetch;
		try {
			const go = providerConfig("https://opencode.ai/inference/go/openai/v1");
			for (const sessionId of [
				"crm-session-a",
				"crm-session-a",
				"crm-session-b",
			])
				await generateText({
					model: modelForProvider(go, sessionId),
					prompt: "Ping",
					maxRetries: 0,
				});
			await generateText({
				model: modelForProvider(
					providerConfig("https://example.com/zen/go/v1"),
					"crm-session-a",
				),
				prompt: "Ping",
				maxRetries: 0,
			});
			expect(sessions[0]).toMatch(/^ses_[a-f0-9]{32}$/);
			expect(sessions[1]).toBe(sessions[0]);
			expect(sessions[2]).not.toBe(sessions[0]);
			expect(sessions[3]).toBeNull();
		} finally {
			globalThis.fetch = originalFetch;
		}
	});

	it("falls back to automatic tool choice when thinking mode forbids a forced call", async () => {
		const requests: string[] = [];
		const server = Bun.serve({
			port: 0,
			async fetch(request) {
				const body = await request.text();
				requests.push(body);
				if (body.includes('"tool_choice":{"type":"function"')) {
					return Response.json(
						{
							error: {
								message: "Thinking mode does not support this tool_choice",
								type: "invalid_request_error",
							},
						},
						{ status: 400 },
					);
				}
				return Response.json(toolCallResponse);
			},
		});
		try {
			const result = await verifyModelProvider(
				providerConfig(`http://127.0.0.1:${server.port}/v1`),
			);
			expect(result).toEqual({ outcome: "valid" });
			expect(requests.length).toBe(2);
		} finally {
			server.stop(true);
		}
	});

	it("stays unknown when the automatic retry cannot reach the provider", async () => {
		const server = Bun.serve({
			port: 0,
			async fetch(request) {
				const body = await request.text();
				if (body.includes('"tool_choice":{"type":"function"')) {
					return Response.json(
						{
							error: {
								message: "Thinking mode does not support this tool_choice",
								type: "invalid_request_error",
							},
						},
						{ status: 400 },
					);
				}
				return Response.json(
					{ error: { message: "upstream exploded", type: "server_error" } },
					{ status: 500 },
				);
			},
		});
		try {
			const result = await verifyModelProvider(
				providerConfig(`http://127.0.0.1:${server.port}/v1`),
			);
			expect(result).toEqual({
				outcome: "unknown",
				reason: "provider-unavailable",
			});
		} finally {
			server.stop(true);
		}
	});
});
