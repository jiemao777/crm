const database = new URL(process.env.DATABASE_URL ?? "");
const port = Number(process.env.PORT);
if (database.hostname !== "127.0.0.1" || database.port !== "55440" || database.pathname !== "/crm_ingcho_preview_pangoo_20261021") {
	throw new Error("Only the existing local Pangoo database is allowed.");
}
if (port !== 3301 || process.env.AUTH_COOKIE_PREFIX !== "crm-pangoo-local") {
	throw new Error("Pangoo requires its dedicated port and cookie prefix.");
}
if (
	process.env.NODE_ENV !== "test" ||
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_SEND_QUEUE_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false" ||
	process.env.AGENT_BRIDGE_SECRET
) {
	throw new Error("Local Pangoo requires disabled sending, synchronization and Agent work.");
}
const { default: fs } = await import("node:fs");
fs.writeFileSync(new URL("../../.scratch/pangoo-local-runtime/safety.json", import.meta.url), JSON.stringify({ database: database.pathname.slice(1), pid: process.pid, flags: Object.fromEntries(["MAIL_SENDING_ENABLED", "MAIL_SEND_QUEUE_ENABLED", "MAIL_AUTO_SYNC_ENABLED", "AGENT_BACKGROUND_TASKS_ENABLED"].map(key => [key, process.env[key]])), at: new Date().toISOString() }, null, 2));
const { createApp } = await import("../../apps/api/src/create-app");
const { ZohoSmtpService } = await import("../../apps/api/src/zoho/zoho-smtp.service");
const { MailSubmissionError } = await import("../../apps/api/src/zoho/mail-submission");
const app = await createApp();
app.get(ZohoSmtpService).send = async () => {
	throw new MailSubmissionError("rejected");
};
const blocked = new Set([
	"google.sendZohoMail",
	"google.sendDraft",
	"google.recoverSend",
	"google.syncNow",
	"google.connectZoho",
	"google.backfillZoho",
	"google.refreshMail",
	"google.syncZohoNow",
	"google.backfillGmailSent",
	"google.continueGmailSentBackfill",
]);
app.use(
	(
		request: { originalUrl: string; method: string },
		response: { status: (code: number) => { json: (body: unknown) => void } },
		next: () => void,
	) => {
		const pathname = decodeURIComponent(request.originalUrl.split("?")[0] ?? "");
		const procedures = pathname.replace(/^\/(?:api\/)?trpc\//, "").split(",");
		if (
			/\/cron(?:\/|$)/.test(pathname) ||
			(request.method === "POST" && procedures.some((procedure) => blocked.has(procedure)))
		) {
			response.status(403).json({
				error: {
					message: "Sending and synchronization are disabled for local Pangoo.",
					code: -32003,
					data: { code: "FORBIDDEN", httpStatus: 403 },
				},
			});
			return;
		}
		next();
	},
);
app.enableShutdownHooks();
await app.listen(port, "127.0.0.1");
process.stdout.write(`Local Pangoo API ready on 127.0.0.1:${port}\n`);
