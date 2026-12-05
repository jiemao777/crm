import { LEAD_EXTRACTION_BRIDGE_TIMEOUT_MS } from "@crm/db/crm-assistant";
import type { z } from "zod";
import { bridge } from "../agent/bridge";
export async function requestQuotationExtraction<T>(
	mode: "email_body" | "email_thread" | "table_mapping",
	text: string,
	userId: string,
	schema: z.ZodType<T>,
): Promise<{ result: T; notice: null } | { result: null; notice: string }> {
	const agent = bridge();
	if (!agent) return { result: null, notice: "AI 未配置" };
	try {
		const response = await fetch(agent.url("/internal/crm/extract-quotation"), {
			method: "POST",
			headers: {
				authorization: "Bearer " + agent.secret,
				"content-type": "application/json",
			},
			body: JSON.stringify({ mode, text, usageUserId: userId }),
			signal: AbortSignal.timeout(LEAD_EXTRACTION_BRIDGE_TIMEOUT_MS),
		});
		if (!response.ok)
			return {
				result: null,
				notice:
					response.status === 401
						? "AI 连接配置不一致"
						: response.status === 412
							? "工作区 AI 已关闭"
							: "AI 暂不可用",
			};
		return {
			result: schema.parse((await response.json()).result),
			notice: null,
		};
	} catch {
		return { result: null, notice: "AI 暂不可用" };
	}
}
