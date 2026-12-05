import { writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55440" ||
	database.pathname !== "/crm_pangoo_3300_current_20261125" ||
	process.env.PORT !== "3301" ||
	process.env.AUTH_COOKIE_PREFIX !== "crm-pangoo-local" ||
	process.env.NODE_ENV !== "production"
) {
	throw new Error("Unexpected local Pangoo API configuration");
}

const flags = Object.fromEntries(
	[
		"MAIL_SENDING_ENABLED",
		"MAIL_SEND_QUEUE_ENABLED",
		"MAIL_AUTO_SYNC_ENABLED",
		"AGENT_BACKGROUND_TASKS_ENABLED",
	].map((key) => [key, process.env[key]]),
);
if (
	flags.MAIL_SENDING_ENABLED !== "false" ||
	flags.MAIL_SEND_QUEUE_ENABLED !== "false" ||
	flags.MAIL_AUTO_SYNC_ENABLED !== "true" ||
	flags.AGENT_BACKGROUND_TASKS_ENABLED !== "false" ||
	(process.env.AGENT_BRIDGE_SECRET && process.env.AGENT_URL !== "http://127.0.0.1:20122")
) {
	throw new Error(
		"Unexpected local Pangoo mail or background Agent configuration",
	);
}

process.env.PRODUCT_IMAGE_STORAGE_DIR ||= fileURLToPath(
	new URL("../../.scratch/pangoo-local-runtime/product-images/", import.meta.url),
);
process.env.SUPPLIER_DIRECTORY_READ_FOR_MEMBERS = "true";

const { createApp } = await import("../../apps/api/src/create-app");
const { ZohoSmtpService } = await import(
	"../../apps/api/src/zoho/zoho-smtp.service"
);
const { MailSubmissionError } = await import(
	"../../apps/api/src/zoho/mail-submission"
);
const app = await createApp();
app.get(ZohoSmtpService).send = async () => {
	throw new MailSubmissionError("rejected");
};
const disabledProcedures = new Set([
	"google.sendZohoMail",
	"google.sendDraft",
	"google.recoverSend",
	"google.syncNow",
	"google.connectZoho",
	"google.backfillZoho",
	"google.syncZohoNow",
	"google.backfillGmailSent",
	"google.continueGmailSentBackfill",
]);
function previewGuard(
	request: IncomingMessage,
	response: ServerResponse,
	next: () => void,
) {
	const pathname = decodeURIComponent(request.url?.split("?")[0] ?? "");
	const procedures = pathname.replace(/^\/(?:api\/)?trpc\//, "").split(",");
	if (
		/\/cron(?:\/|$)/.test(pathname) ||
		procedures.some((name) => disabledProcedures.has(name))
	) {
		response.writeHead(403, { "content-type": "application/json" });
		response.end(
			JSON.stringify({
				error: {
					message: "此操作在本机 Pangoo 中已停用。",
					code: -32003,
					data: { code: "FORBIDDEN", httpStatus: 403 },
				},
			}),
		);
		return;
	}
	next();
}
app.use(previewGuard);
app.enableShutdownHooks();
await app.listen(3301, "127.0.0.1");
writeFileSync(
	new URL("../../.scratch/pangoo-local-runtime/safety.json", import.meta.url),
	JSON.stringify({
		database: database.pathname.slice(1),
		pid: process.pid,
		flags,
		supplierDirectoryReadForMembers:
			process.env.SUPPLIER_DIRECTORY_READ_FOR_MEMBERS === "true",
		at: new Date().toISOString(),
		release: "current-api",
	}),
);
