export function safeSyncReason(value: unknown): string {
	const message = value instanceof Error ? value.message : String(value ?? "");
	if (
		/incomplete|missing source|unparsed|unavailable message|attachment/i.test(
			message,
		)
	)
		return "A message is incomplete or unavailable. The sync cursor was not advanced. Check the original mailbox before retrying.";
	if (
		/history.*expired|cursor.*invalid|continuity|mailbox.*changed|UIDVALIDITY/i.test(
			message,
		)
	)
		return "Mailbox history changed or expired. Sync is paused to avoid silently skipping mail. Review the continuity gap before resetting the connection.";
	if (/auth|credential|token|unauthorized|reconnect/i.test(message))
		return "Mailbox authorization failed. Reconnect the mailbox in Settings.";
	if (/quota|rate.limit|429/i.test(message))
		return "The provider rate limit was reached. Retry after the waiting period.";
	if (/timeout|timed out|connect|socket|network|enotfound|econn/i.test(message))
		return "The mailbox could not be reached. Check the connection and try again.";
	return "Sync did not complete. No success is implied; check the mailbox connection and retry.";
}
