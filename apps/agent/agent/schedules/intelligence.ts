import { defineSchedule } from "eve/schedules";
import { backgroundTasksEnabled } from "../lib/background-tasks";
import { scheduleInquirySweep } from "../lib/tasks";
import { workspaceAiEnabled } from "../lib/workspace-ai";

export default defineSchedule({
	cron: "23 3 * * *",
	async run() {
		if (!backgroundTasksEnabled() || !(await workspaceAiEnabled())) return;
		await scheduleInquirySweep();
	},
});
