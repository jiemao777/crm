import { defineHook } from "eve/hooks";
import { requireWorkspaceAi } from "../lib/workspace-ai";

export default defineHook({
	events: {
		"turn.started": requireWorkspaceAi,
		"model.started": requireWorkspaceAi,
	},
});
