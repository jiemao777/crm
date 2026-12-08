import "@crm/env/load";

import { DEFAULT_AGENT_MODEL } from "@crm/db/settings";
import { type AgentDefinition, defineAgent, defineDynamic } from "eve";
import { logCapabilities } from "./lib/capabilities";
import { fallbackModel, selectedModel } from "./lib/model";
import { configuredAgentModel } from "./lib/model-provider";

void logCapabilities();

const agent: AgentDefinition = defineAgent({
	build: {
		externalDependencies: ["onnxruntime-node", "pdfjs-dist", "@napi-rs/canvas"],
	},
	model: defineDynamic(async (ctx) => {
		const configured = await configuredAgentModel(ctx.session.id);
		if (configured) return configured;
		const selection = await selectedModel();
		if (selection) return selection;
		return {
			model: fallbackModel(),
			modelContextWindowTokens: DEFAULT_AGENT_MODEL.contextWindowTokens,
		};
	}),
	compaction: {
		threshold: 0.6,
	},
});

export default agent;
