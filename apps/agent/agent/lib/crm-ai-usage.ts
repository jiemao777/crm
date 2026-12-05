import { db } from "@crm/db";
import type { CrmAiTask } from "@crm/db/crm-assistant";
import { activeModel, type RuntimeModel } from "./model";

type TokenUsage = { inputTokens?: number; outputTokens?: number };
type Call = {
	id?: string;
	userId: string;
	task: CrmAiTask;
	succeeded: boolean;
	provider?: string;
	modelId?: string;
	occurredAt?: Date;
	usage?: TokenUsage;
};

function tokenCount(n: number | undefined) {
	return n !== undefined && Number.isInteger(n) && n >= 0 && n <= 2147483647
		? n
		: null;
}

export async function recordCrmAiCall({ usage, ...call }: Call) {
	try {
		await db.crmAiCall.createMany({
			data: {
				...call,
				provider: call.provider?.slice(0, 100),
				modelId: call.modelId?.slice(0, 200),
				inputTokens: tokenCount(usage?.inputTokens),
				outputTokens: tokenCount(usage?.outputTokens),
			},
			skipDuplicates: true,
		});
	} catch {
		console.error("[agent] Could not persist a CRM AI usage record.");
	}
}

export async function recordFailedCrmAiCall(
	call: Omit<Call, "succeeded" | "usage"> & { id: string },
) {
	await recordCrmAiCall({ ...call, succeeded: false });
	try {
		await db.crmAiCall.updateMany({
			where: { id: call.id, succeeded: true },
			data: { succeeded: false },
		});
	} catch {
		console.error("[agent] Could not persist a CRM AI usage record.");
	}
}

export async function runCrmModel<T extends { totalUsage: TokenUsage }>(
	task: Exclude<CrmAiTask, "chat">,
	userId: string | undefined,
	generate: (model: RuntimeModel, maxRetries?: number) => Promise<T>,
): Promise<T> {
	const model = await activeModel();
	if (!userId) return generate(model);
	const call = {
		userId,
		task,
		provider: typeof model === "string" ? undefined : model.provider,
		modelId: typeof model === "string" ? model : model.modelId,
		occurredAt: new Date(),
	};
	try {
		const result = await generate(model, 0);
		await recordCrmAiCall({
			...call,
			succeeded: true,
			usage: result.totalUsage,
		});
		return result;
	} catch (error) {
		await recordCrmAiCall({ ...call, succeeded: false });
		throw error;
	}
}
