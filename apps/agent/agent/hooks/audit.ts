import { db } from "@crm/db";
import { defineHook } from "eve/hooks";
import { currentFocus } from "../lib/focus";

export default defineHook({
	events: {
		async "*"(event, ctx) {
			try {
				await db.agentEvent.createMany({
					data: [
						{
							id: `${ctx.session.id}:${ctx.position.line}:${ctx.position.index}`,
							sessionId: ctx.session.id,
							contactId: currentFocus().contactId,
							type: event.type,
							data: {
								v: 27,
								data: event.data ?? {},
								...("scope" in event && event.scope
									? { scope: event.scope }
									: {}),
							} as object,
							emittedAt: ctx.now,
						},
					],
					skipDuplicates: true,
				});
			} catch (error) {
				console.warn("[audit] could not record event", {
					type: event.type,
					reason: error instanceof Error ? error.message : String(error),
				});
			}
		},
	},
});
