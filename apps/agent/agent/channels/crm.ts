import { timingSafeEqual } from "node:crypto";
import { db, EnrichmentStatus } from "@crm/db";
import {
	AGENT_PROVIDER_KINDS,
	AGENT_PROVIDER_PROTOCOLS,
} from "@crm/db/agent-provider";
import { RESEARCH_PROVIDER_KINDS } from "@crm/db/research-provider";
import { WORKSPACE_AI_DISABLED } from "@crm/db/settings";
import { defineChannel, GET, POST } from "eve/channels";
import { z } from "zod";
import { customerAnalysisRoute } from "../lib/customer-analysis";
import { completeCustomerMonitorRun } from "../lib/customer-monitor";
import { recognizeLineRoute } from "../lib/local-recognition";
import { layoutRoute } from "../lib/pdf-layout";
import { verifyOcrModel } from "../lib/pdf-ocr-model";
import { ocrAvailable, drainOcr } from "../lib/pdf-ocr";
import { brief, drainAll, taskAuth } from "../lib/dispatch";
import { settle } from "../lib/enrichment";
import { extractLead } from "../lib/lead-extract";
import { assistMail, mailAssistSchema } from "../lib/mail-assist";
import { mailResearchFields, researchMailSource } from "../lib/mail-research";
import {
	analyzeMailSales,
	mailSalesAnalysisSchema,
} from "../lib/mail-sales-analysis";
import { customProviderConfigured } from "../lib/model";
import {
	configuredAgentModel,
	verifyModelProvider,
} from "../lib/model-provider";
import { quotationExtractionRoute } from "../lib/quotation-extract";
import { verifyResearchProvider } from "../lib/research-provider";
import { completeTask, taskSubject } from "../lib/tasks";
import { workspaceAiEnabled } from "../lib/workspace-ai";

const TASK_MARKER = "task:";

const researchProviderSchema = z.object({
	kind: z.enum(RESEARCH_PROVIDER_KINDS),
	apiKey: z.string().trim().min(1).max(2_000).nullable(),
});

const modelProviderSchema = z.object({
	testMode: z.literal("ocr").optional(),
	ocrModelId: z.string().trim().max(200).nullish(),
	kind: z.enum(AGENT_PROVIDER_KINDS),
	protocol: z.enum(AGENT_PROVIDER_PROTOCOLS),
	baseUrl: z.string().url().nullable(),
	apiKey: z.string().max(2_000).nullable(),
	modelId: z.string().min(1).max(200),
	contextWindowTokens: z.number().int().min(4_096).max(10_000_000),
});

function authorised(request: Request): boolean {
	const secret = process.env.AGENT_BRIDGE_SECRET?.trim();
	if (!secret) return false;

	const expected = Buffer.from(`Bearer ${secret}`);
	const actual = Buffer.from(request.headers.get("authorization") ?? "");
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function aiPost(path: string, handler: Parameters<typeof POST<undefined>>[1]) {
	return POST(path, async (request, context) => {
		if (!authorised(request))
			return new Response("Unauthorized", { status: 401 });
		if (!(await workspaceAiEnabled()))
			return Response.json({ error: WORKSPACE_AI_DISABLED }, { status: 412 });
		return handler(request, context);
	});
}

export function taskToken(taskId: string): string {
	return `${TASK_MARKER}${taskId}`;
}

export function taskFromToken(token: string | undefined): string | null {
	if (!token) return null;

	const marker = token.lastIndexOf(TASK_MARKER);
	if (marker === -1) return null;

	const id = token.slice(marker + TASK_MARKER.length);
	return id.length > 0 ? id : null;
}

export default defineChannel({
	routes: [
		aiPost("/internal/crm/pdf-layout", layoutRoute),
		aiPost("/internal/crm/pdf-recognize-line", recognizeLineRoute),
		GET("/internal/crm/pdf-ocr-status", async (request) => {
			if (!authorised(request)) return new Response(null, { status: 401 });
			return Response.json({
				available: await ocrAvailable().catch(() => false),
			});
		}),
		aiPost(
			"/internal/crm/pdf-ocr-dispatch",
			async (_request, { waitUntil }) => {
				waitUntil(drainOcr());
				return new Response(null, { status: 202 });
			},
		),
		aiPost("/internal/crm/customer-analysis", customerAnalysisRoute),
		aiPost("/internal/crm/mail-research", async (request) => {
			const parsed = mailResearchFields.safeParse(
				await request.json().catch(() => null),
			);
			if (!parsed.success)
				return new Response("Invalid request", { status: 400 });
			try {
				return Response.json(await researchMailSource(parsed.data));
			} catch {
				return Response.json(
					{ error: "背调服务暂不可用，来源信息已保存，请稍后重试" },
					{ status: 503 },
				);
			}
		}),
		aiPost("/internal/crm/mail-sales-analysis", async (request) => {
			const parsed = mailSalesAnalysisSchema.safeParse(
				await request.json().catch(() => null),
			);
			if (!parsed.success)
				return new Response("Invalid request", { status: 400 });
			try {
				return Response.json(await analyzeMailSales(parsed.data));
			} catch {
				return Response.json(
					{ error: "Sales analysis unavailable" },
					{ status: 503 },
				);
			}
		}),
		aiPost("/internal/crm/customer-monitor", async (request, { waitUntil }) => {
			const parsed = z
				.object({ runId: z.string().min(1).max(100) })
				.strict()
				.safeParse(await request.json().catch(() => null));
			if (!parsed.success)
				return new Response("Invalid request", { status: 400 });
			waitUntil(completeCustomerMonitorRun(parsed.data.runId));
			return Response.json({ accepted: true });
		}),
		GET("/internal/crm/mail-assist-status", async (request) => {
			if (!authorised(request))
				return new Response("Unauthorized", { status: 401 });
			try {
				return Response.json({
					available:
						(await workspaceAiEnabled()) &&
						(Boolean(await configuredAgentModel()) ||
							customProviderConfigured() ||
							Boolean(
								process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN,
							)),
				});
			} catch {
				return Response.json({ available: false });
			}
		}),
		aiPost("/internal/crm/mail-assist", async (request) => {
			const parsed = mailAssistSchema.safeParse(
				await request.json().catch(() => null),
			);
			if (!parsed.success)
				return Response.json(
					{ error: "Invalid mail assistance request." },
					{ status: 400 },
				);
			try {
				return Response.json(await assistMail(parsed.data));
			} catch {
				return Response.json(
					{ error: "Mail assistance is unavailable." },
					{ status: 503 },
				);
			}
		}),
		aiPost("/internal/crm/dispatch", async (_request, { from, waitUntil }) => {
			waitUntil(
				drainAll(async (task) => {
					const delivery = await from(taskToken(task.id)).send(brief(task), {
						auth: taskAuth(task),
					});
					return { id: delivery.sessionId };
				}),
			);

			return new Response(null, { status: 202 });
		}),

		aiPost("/internal/crm/verify-research-provider", async (request) => {
			const parsed = researchProviderSchema.safeParse(
				await request.json().catch(() => null),
			);
			if (!parsed.success) {
				return Response.json(
					{ outcome: "invalid", reason: "Invalid research provider." },
					{ status: 400 },
				);
			}

			if (parsed.data.kind === "context") {
				if (!parsed.data.apiKey) {
					return Response.json(
						{ outcome: "invalid", reason: "Context requires an API key." },
						{ status: 400 },
					);
				}
				return Response.json(
					await verifyResearchProvider({
						kind: "context",
						apiKey: parsed.data.apiKey,
					}),
				);
			}

			return Response.json(
				await verifyResearchProvider({
					kind: "tavily",
					apiKey: parsed.data.apiKey,
				}),
			);
		}),

		aiPost("/internal/crm/verify-model-provider", async (request) => {
			const parsed = modelProviderSchema.safeParse(
				await request.json().catch(() => null),
			);
			if (!parsed.success) {
				return Response.json(
					{
						outcome: "invalid",
						reason: "invalid-configuration",
					},
					{ status: 400 },
				);
			}

			return Response.json(
				parsed.data.testMode === "ocr"
					? await verifyOcrModel(parsed.data, parsed.data.ocrModelId)
					: await verifyModelProvider(parsed.data),
			);
		}),

		aiPost("/internal/crm/extract-quotation", quotationExtractionRoute),
		aiPost("/internal/crm/extract-lead", async (request) => {
			const body = (await request.json().catch(() => null)) as {
				text?: unknown;
				usageUserId?: unknown;
			} | null;
			const text = typeof body?.text === "string" ? body.text.trim() : "";

			if (!text || text.length > 10_000) {
				return Response.json(
					{ error: "Lead text must contain between 1 and 10000 characters." },
					{ status: 400 },
				);
			}

			try {
				const usageUserId = z
					.string()
					.min(1)
					.max(200)
					.safeParse(body?.usageUserId);
				return Response.json({
					result: await extractLead(text, usageUserId.data),
				});
			} catch (error) {
				console.error(
					`[agent] lead extraction failed: ${
						error instanceof Error ? error.message : String(error)
					}`,
				);
				return Response.json({ result: null }, { status: 503 });
			}
		}),
	],

	events: {
		async "turn.settled"(event, ctx) {
			const taskId = taskFromToken(ctx.channel.continuation?.token);
			if (!taskId) return;

			if (event.data.outcome === "completed") {
				const subject = await completeTask(taskId, "ran");
				if (subject) await settle(subject, EnrichmentStatus.COMPLETE);
				return;
			}

			if (event.data.outcome === "failed")
				await failTask(
					taskId,
					event.data.error?.message ?? "The research turn failed.",
				);
		},

		async "session.ended"(event, ctx) {
			const taskId = taskFromToken(ctx.channel.continuation?.token);
			if (!taskId || event.data.outcome !== "failed") return;
			await failTask(
				taskId,
				event.data.error?.message ?? "The research session failed.",
			);
		},
	},

	async receive({ message, target, ...options }, { from }) {
		if (!(await workspaceAiEnabled())) throw new Error(WORKSPACE_AI_DISABLED);
		const taskId = typeof target?.taskId === "string" ? target.taskId : null;

		return from(
			taskId ? taskToken(taskId) : `adhoc:${crypto.randomUUID()}`,
		).send(message, options);
	},
});

async function failTask(taskId: string, reason: string): Promise<void> {
	const subject = await taskSubject(taskId);
	if (!subject) return;
	const task = await db.agentTask.findUnique({
		where: { id: taskId },
		select: { finishedAt: true },
	});
	if (task?.finishedAt) return;
	await settle(subject, EnrichmentStatus.FAILED, reason);
}
