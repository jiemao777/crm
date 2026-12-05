export function authCookiePrefix(value: string | undefined): string {
	const prefix = value?.trim() || "crm";
	if (!/^[a-z][a-z0-9-]{0,47}$/.test(prefix))
		throw new Error("AUTH_COOKIE_PREFIX must be a lowercase cookie namespace");
	return prefix;
}

export const AUTH_COOKIE_PREFIX = authCookiePrefix(
	process.env.AUTH_COOKIE_PREFIX,
);

export function useSecureAuthCookies(
	apiUrl: string,
	production: boolean,
): boolean {
	const address = new URL(apiUrl);
	const localHttp =
		address.protocol === "http:" &&
		["localhost", "127.0.0.1", "[::1]"].includes(address.hostname);
	return address.protocol === "https:" || (production && !localHttp);
}
