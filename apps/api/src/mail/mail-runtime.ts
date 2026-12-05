export function mailSendingEnabled(): boolean {
	return process.env.MAIL_SENDING_ENABLED !== "false";
}

export function mailRuntime() {
	const enabled = process.env.MAIL_AUTO_SYNC_ENABLED;
	return {
		sendingEnabled: mailSendingEnabled(),
		automaticSync:
			enabled === "true" ||
			(enabled !== "false" && process.env.NODE_ENV === "development"),
		intervalSeconds: Number(process.env.MAIL_SYNC_INTERVAL_SECONDS) || 300,
	};
}
