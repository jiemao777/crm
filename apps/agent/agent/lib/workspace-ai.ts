import { db } from "@crm/db";
import {
	readWorkspaceAiEnabled,
	WORKSPACE_AI_DISABLED,
} from "@crm/db/settings";

export function workspaceAiEnabled() {
	return readWorkspaceAiEnabled(db).catch(() => false);
}

export async function requireWorkspaceAi() {
	if (!(await workspaceAiEnabled())) throw new Error(WORKSPACE_AI_DISABLED);
}
