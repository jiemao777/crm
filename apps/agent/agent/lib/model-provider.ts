import "@crm/env/load";

import { createHash, randomUUID } from "node:crypto";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGateway } from "@ai-sdk/gateway";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { db } from "@crm/db";
import {
	type AgentProviderRuntimeConfig,
	type StoredAgentProvider,
	agentProviderPreset,
	type AgentProviderVerificationReason,
	isAgentProviderKind,
	isAgentProviderProtocol,
	readActiveAgentProvider,
} from "@crm/db/agent-provider";
import { credentialCipher, credentialEncryptionKey } from "@crm/db/credentials";
import { generateText, type LanguageModel, tool } from "ai";
import { z } from "zod";

export type ResolvedAgentModel = {
	model: LanguageModel;
	modelContextWindowTokens: number;
};

const OPEN_CODE_GO_BASE =
	/^https:\/\/opencode\.ai\/(?:zen\/go\/v1|inference\/go\/(?:(?:openai|anthropic)\/v1|google\/v1beta))\/?$/;

function openCodeGoOptions(baseUrl: string | null, sessionId?: string) {
	if (!baseUrl || !OPEN_CODE_GO_BASE.test(baseUrl)) return undefined;
	const id = createHash("sha256")
		.update(sessionId ?? randomUUID())
		.digest("hex")
		.slice(0, 32);
	return {
		headers: { "x-opencode-session": `ses_${id}` },
		fetch: new Proxy(fetch, {
			apply(target, receiver, [input, init]: Parameters<typeof fetch>) {
				const headers = new Headers(
					init?.headers ??
						(input instanceof Request ? input.headers : undefined),
				);
				headers.set("user-agent", "AIcrm-Agent/1.0");
				return Reflect.apply(target, receiver, [input, { ...init, headers }]);
			},
		}),
	};
}

export function modelForProvider(
	config: AgentProviderRuntimeConfig,
	sessionId?: string,
): Exclude<LanguageModel, string> {
	const goOptions = openCodeGoOptions(config.baseUrl, sessionId);
	if (config.protocol === "gateway") {
		return createGateway({
			apiKey: requireApiKey(config),
			...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
		}).chat(config.modelId);
	}

	if (config.protocol === "anthropic-messages") {
		return createAnthropic({
			apiKey: requireApiKey(config),
			...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
			...goOptions,
			name: `crm.${config.kind}`,
		}).messages(config.modelId);
	}

	if (config.protocol === "google-generative-ai") {
		return createGoogle({
			apiKey: requireApiKey(config),
			...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
			...goOptions,
			name: `crm.${config.kind}`,
		}).chat(config.modelId);
	}

	const openai = createOpenAI({
		apiKey: config.apiKey ?? "local",
		...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
		...goOptions,
		name: `crm.${config.kind}`,
	});
	return config.protocol === "openai-responses"
		? openai.responses(config.modelId)
		: openai.chat(config.modelId);
}

export type ModelProviderVerification =
	| { outcome: "valid"; text?: string }
	| {
			outcome: "invalid" | "unknown";
			reason: AgentProviderVerificationReason;
	  };

export async function verifyModelProvider(
	config: AgentProviderRuntimeConfig,
): Promise<ModelProviderVerification> {
	const sessionId = randomUUID();
	try {
		return verdict(await probeProvider(config, true, sessionId));
	} catch (error) {
		const status = statusCodeOf(error);
		console.error(
			`[agent] provider verification failed: ${describeVerificationError(error, status)}`,
		);
		if (status === 401) {
			return {
				outcome: "invalid",
				reason: "provider-invalid-key",
			};
		}
		if (status === 400 && toolChoiceUnsupported(error)) {
			try {
				return verdict(await probeProvider(config, false, sessionId));
			} catch (retryError) {
				const retryStatus = statusCodeOf(retryError);
				console.error(
					`[agent] provider verification retry failed: ${describeVerificationError(retryError, retryStatus)}`,
				);
				return retryStatus === 401
					? { outcome: "invalid", reason: "provider-invalid-key" }
					: { outcome: "unknown", reason: "provider-unavailable" };
			}
		}
		return {
			outcome: "unknown",
			reason: "provider-unavailable",
		};
	}
}

async function probeProvider(
	config: AgentProviderRuntimeConfig,
	forceToolCall: boolean,
	sessionId: string,
) {
	return generateText({
		model: modelForProvider(config, sessionId),
		prompt: forceToolCall
			? "Call provider_test once."
			: "Call the provider_test tool once, then stop.",
		tools: {
			provider_test: tool({
				description: "Verify that this model supports tool calls.",
				inputSchema: z.object({}),
			}),
		},
		toolChoice: forceToolCall
			? { type: "tool", toolName: "provider_test" }
			: "auto",
		maxOutputTokens: forceToolCall ? 32 : 4_096,
		maxRetries: 0,
		timeout: { totalMs: 30_000 },
	});
}

function verdict(result: { toolCalls: unknown[] }): ModelProviderVerification {
	return result.toolCalls.length > 0
		? { outcome: "valid" }
		: {
				outcome: "unknown",
				reason: "provider-empty-response",
			};
}

function toolChoiceUnsupported(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error);
	return /tool[_\s-]?choice/i.test(message);
}

function describeVerificationError(error: unknown, status: number | null) {
	const message = error instanceof Error ? error.message : String(error);
	const scrubbed = message
		.replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
		.replace(/[A-Za-z0-9_-]{24,}/g, "[redacted]")
		.slice(0, 300);
	return status ? `status ${status}: ${scrubbed}` : scrubbed;
}

export function providerConfig(
	provider: StoredAgentProvider,
	env = process.env,
): AgentProviderRuntimeConfig {
	if (
		!isAgentProviderKind(provider.kind) ||
		!isAgentProviderProtocol(provider.protocol)
	) {
		throw new Error("The active provider has an unsupported adapter.");
	}
	const apiKey = provider.encryptedApiKey
		? credentialCipher(credentialEncryptionKey(env))?.decrypt(
				provider.encryptedApiKey,
			)
		: null;
	if (
		(provider.encryptedApiKey ||
			agentProviderPreset(provider.kind).apiKeyRequired) &&
		!apiKey
	) {
		throw new Error("Provider credentials unavailable.");
	}
	return {
		kind: provider.kind,
		protocol: provider.protocol,
		baseUrl: provider.baseUrl,
		apiKey: apiKey ?? null,
		modelId: provider.modelId,
		contextWindowTokens: provider.contextWindowTokens,
	};
}

export async function configuredAgentModel(
	sessionId?: string,
): Promise<ResolvedAgentModel | null> {
	try {
		const provider = await readActiveAgentProvider(db);
		if (!provider) return null;
		return {
			model: modelForProvider(providerConfig(provider), sessionId),
			modelContextWindowTokens: provider.contextWindowTokens,
		};
	} catch (error) {
		console.error(
			`[agent] could not resolve the configured model provider: ${
				error instanceof Error ? error.message : String(error)
			}`,
		);
		return null;
	}
}

function requireApiKey(config: AgentProviderRuntimeConfig): string {
	if (config.apiKey) return config.apiKey;
	throw new Error(`${config.kind} requires an API key.`);
}

export function statusCodeOf(error: unknown): number | null {
	let current: unknown = error;
	for (let depth = 0; depth < 5; depth += 1) {
		if (!current || typeof current !== "object") return null;
		if ("statusCode" in current && typeof current.statusCode === "number") {
			return current.statusCode;
		}
		if ("lastError" in current) {
			current = current.lastError;
			continue;
		}
		if ("cause" in current) {
			current = current.cause;
			continue;
		}
		return null;
	}
	return null;
}
