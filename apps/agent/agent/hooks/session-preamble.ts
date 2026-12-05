import { defineHook, type HookContext } from "eve/hooks";
import { focus, focusOn, setBudget } from "../lib/focus";
import { sessionBudget, sessionContext } from "../lib/session-context";

async function restoreFocus(_event: unknown, ctx: HookContext): Promise<void> {
	if (focus.get().sessionId === ctx.session.id) return;

	const budget = sessionBudget(ctx.session);
	if (budget) setBudget(budget);

	const context = await sessionContext(ctx.session);
	focusOn({ ...context.focus, sessionId: ctx.session.id });
}

export default defineHook({
	events: {
		"turn.started": restoreFocus,
		"model.started": restoreFocus,
	},
});
