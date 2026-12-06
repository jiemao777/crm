import { defineHook, type HookContext } from "eve/hooks";
import { recordCrmAiCall, recordFailedCrmAiCall } from "../lib/crm-ai-usage";

function chatUser(ctx: HookContext): string | null {
	const auth = ctx.session.auth.current;
	if (auth?.authenticator !== "crm-app" || auth.principalType !== "user")
		return null;
	return auth.principalId ?? null;
}

export default defineHook({
	events: {
		async "usage.recorded"(event, ctx) {
			const userId = chatUser(ctx);
			const owner = event.data.owner;
			if (
				!userId ||
				event.data.kind !== "model" ||
				!owner ||
				!("runId" in owner)
			)
				return;
			await recordCrmAiCall({
				id: `chat:${ctx.session.id}:${owner.runId}`,
				userId,
				task: "chat",
				succeeded: true,
				usage: event.data.usage,
			});
		},
		async "model.settled"(event, ctx) {
			const userId = chatUser(ctx);
			if (!userId || event.data.outcome !== "failed") return;
			await recordFailedCrmAiCall({
				id: `chat:${ctx.session.id}:${event.data.runId}`,
				userId,
				task: "chat",
			});
		},
	},
});
