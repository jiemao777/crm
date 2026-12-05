export function backgroundTasksEnabled(): boolean {
	return process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false";
}
