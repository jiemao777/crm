import {
	AGENT_PROVIDER_VERIFICATION_REASONS,
	type AgentProviderRuntimeConfig,
} from "@crm/db/agent-provider";
import { Injectable, Logger } from "@nestjs/common";
import { z } from "zod";
import { bridge } from "./bridge";

const VERIFY_TIMEOUT_MS = 45_000;

const verificationSchema = z.discriminatedUnion("outcome", [
	z.object({
		outcome: z.literal("valid"),
		text: z.string().max(1000).optional(),
	}),
	z.object({
		outcome: z.literal("invalid"),
		reason: z.enum(AGENT_PROVIDER_VERIFICATION_REASONS),
	}),
	z.object({
		outcome: z.literal("unknown"),
		reason: z.enum(AGENT_PROVIDER_VERIFICATION_REASONS),
	}),
]);

export type AgentProviderVerification = z.infer<typeof verificationSchema>;

@Injectable()
export class AgentProviderVerificationService {
	private readonly logger = new Logger(AgentProviderVerificationService.name);

	async verify(
		provider: AgentProviderRuntimeConfig,
		ocr?: { ocrModelId: string | null },
	): Promise<AgentProviderVerification> {
		const agent = bridge();
		if (!agent) {
			return {
				outcome: "unknown",
				reason: "agent-not-configured",
			};
		}

		try {
			const response = await fetch(
				agent.url("/internal/crm/verify-model-provider"),
				{
					method: "POST",
					headers: {
						authorization: `Bearer ${agent.secret}`,
						"content-type": "application/json",
					},
					body: JSON.stringify({
						...provider,
						...(ocr && { ...ocr, testMode: "ocr" }),
					}),
					redirect: "error",
					signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
				},
			);
			const parsed = verificationSchema.safeParse(
				await response.json().catch(() => null),
			);
			if (response.ok && parsed.success) {
				const result = parsed.data;
				if (result.outcome !== "valid") return result;
				if (!ocr) return { outcome: "valid" };
				if (
					result.text?.trim() &&
					!(provider.apiKey && result.text.includes(provider.apiKey))
				)
					return result;
			}

			this.logger.warn({
				message: "Agent provider verification failed",
				status: response.status,
			});
			return {
				outcome: "unknown",
				reason: "verification-failed",
			};
		} catch {
			this.logger.warn({
				message: "Agent provider verification was unavailable",
			});
			return {
				outcome: "unknown",
				reason: "agent-unreachable",
			};
		}
	}
}
