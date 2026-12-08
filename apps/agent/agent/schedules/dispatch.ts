import { defineSchedule } from "eve/schedules";
import { drainOcr } from "../lib/pdf-ocr";
import crm from "../channels/crm";
import { brief, drainAll, taskAuth } from "../lib/dispatch";

export default defineSchedule({
	cron: "* * * * *",
	async run({ to, waitUntil, appAuth }) {
		waitUntil(drainOcr());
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
