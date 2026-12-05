import { expect, test } from "bun:test";

test("candidate API starts, closes and restarts only against an owned database", async () => {
	const url = new URL(process.env.DATABASE_URL ?? "");
	if (
		url.hostname !== "127.0.0.1" ||
		url.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(url.pathname)
	)
		throw Error("Owned database required");
	for (const key of [
		"MAIL_SENDING_ENABLED",
		"MAIL_SEND_QUEUE_ENABLED",
		"MAIL_AUTO_SYNC_ENABLED",
		"AGENT_BACKGROUND_TASKS_ENABLED",
	])
		process.env[key] = "false";
	process.env.AGENT_BRIDGE_SECRET = "";
	process.env.AGENT_URL = "http://127.0.0.1:9";
	const { createApp } = await import("../src/create-app");
	for (let run = 0; run < 2; run++) {
		const app = await createApp();
		let endpoint = "";
		try {
			await app.listen(0, "127.0.0.1");
			endpoint = await app.getUrl();
			const response = await fetch(`${endpoint}/health`);
			expect(response.status).toBe(200);
		} finally {
			await app.close();
		}
		await expect(fetch(`${endpoint}/health`)).rejects.toThrow();
	}
}, 60000);
