import { defineSchedule } from "eve/schedules";
import {
	drainCustomerMonitors,
	enqueueCustomerMonitorRefreshes,
} from "../lib/customer-monitor";
import { workspaceAiEnabled } from "../lib/workspace-ai";

export default defineSchedule({
	cron: "*/5 * * * *",
	async run() {
		if (
			process.env.CUSTOMER_MONITOR_ENABLED === "true" &&
			(await workspaceAiEnabled())
		) {
			await enqueueCustomerMonitorRefreshes();
			await drainCustomerMonitors();
		}
	},
});
