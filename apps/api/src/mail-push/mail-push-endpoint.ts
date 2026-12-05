const PUSH_SUFFIXES = [
	"fcm.googleapis.com",
	"updates.push.services.mozilla.com",
	"push.services.mozilla.com",
	"push.apple.com",
	"notify.windows.com",
];

export function isPushEndpoint(value: string) {
	try {
		const url = new URL(value);
		if (url.protocol !== "https:") return false;
		const host = url.hostname.toLowerCase();
		return PUSH_SUFFIXES.some(
			(suffix) => host === suffix || host.endsWith(`.${suffix}`),
		);
	} catch {
		return false;
	}
}
