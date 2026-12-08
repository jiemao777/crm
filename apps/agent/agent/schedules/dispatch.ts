import { defineSchedule } from "eve/schedules";
import crm from "../channels/crm";
import { backgroundTasksEnabled } from "../lib/background-tasks";
import { brief, drainAll, taskAuth } from "../lib/dispatch";
import { drainOcr } from "../lib/pdf-ocr";

export default defineSchedule({
	cron: "* * * * *",
	async run({ to, waitUntil, appAuth }) {
		waitUntil(drainOcr());
		if (!backgroundTasksEnabled()) return;
		waitUntil(
			drainAll(async (task) => {
				const delivery = await to(crm, { taskId: task.id }).send(brief(task), {
					auth: taskAuth(task, appAuth),
				});
				return { id: delivery.sessionId };
			}),
		);
	},
});
