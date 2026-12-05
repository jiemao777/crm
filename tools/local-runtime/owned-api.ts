const database = new URL(process.env.DATABASE_URL ?? "");
const port = Number(process.env.OWNED_API_PORT);
if (!/^\/crm_owned_[a-z0-9]+_[a-f0-9]{32}$/.test(database.pathname)) {
	throw new Error("The owned verification API only serves databases created by owned-verification.");
}
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
	throw new Error("OWNED_API_PORT must be a free local port.");
}
if (
	process.env.NODE_ENV !== "test" ||
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false" ||
	process.env.AGENT_BRIDGE_SECRET
) {
	throw new Error("Owned verification requires disabled sending, synchronization and Agent work.");
}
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
					message: "Sending and synchronization are disabled for owned verification.",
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
process.stdout.write(`Owned verification API ready on 127.0.0.1:${port}\n`);
