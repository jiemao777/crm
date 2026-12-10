export const IMAP_GREETING_TIMEOUT_MS = 45_000;

export function imapTransientConnectionReason(code: unknown) {
	switch (code) {
		case "CONNECT_TIMEOUT":
		case "GREETING_TIMEOUT":
		case "ETIMEOUT":
		case "ETIMEDOUT":
			return "network_timeout";
		case "ClosedAfterConnectTLS":
		case "ClosedAfterConnectText":
		case "ECONNRESET":
			return "network_error";
		default:
			return null;
	}
}
