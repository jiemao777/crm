import { defineSchedule } from "eve/schedules";
import crm from "../channels/crm";
import { brief, drainAll, taskAuth } from "../lib/dispatch";

export default defineSchedule({
	cron: "* * * * *",
	async run({ to, waitUntil, appAuth }) {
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
