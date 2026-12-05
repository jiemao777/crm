import { expect, test } from "bun:test";
import { getCookies, getSessionCookie } from "better-auth/cookies";
import {
	AUTH_COOKIE_PREFIX,
	authCookiePrefix,
	useSecureAuthCookies as secureAuthCookies,
} from "../src/cookies";

test("company deployments keep their sessions distinct on one browser host", () => {
	const headers = new Headers({
		cookie:
			"__Secure-crm.session_token=ingcho-session; __Secure-crm-pangoo.session_token=pangoo-session",
	});
	for (const [configured, expected] of [
		[undefined, "ingcho-session"],
		["crm-pangoo", "pangoo-session"],
	] as const) {
		const prefix = authCookiePrefix(configured);
		const cookies = getCookies({
			baseURL: "https://192.168.0.222:3300",
			advanced: { cookiePrefix: prefix, useSecureCookies: true },
		});
		expect(cookies.sessionToken.name).toBe(`__Secure-${prefix}.session_token`);
		expect(getSessionCookie(headers, { cookiePrefix: prefix })).toBe(expected);
	}
	expect(authCookiePrefix(" ")).toBe("crm");
	for (const invalid of ["CRM", "crm;other", "crm.company", "a".repeat(49)])
		expect(() => authCookiePrefix(invalid)).toThrow("AUTH_COOKIE_PREFIX");
});

test("mode-only cookie configuration reproduces the local login mismatch", () => {
	const options = (production: boolean) => ({
		baseURL: "http://localhost:3001",
		advanced: {
			cookiePrefix: AUTH_COOKIE_PREFIX,
			useSecureCookies: production,
		},
	});
	expect(getCookies(options(false)).sessionToken.name).toBe(
		`${AUTH_COOKIE_PREFIX}.session_token`,
	);
	expect(getCookies(options(true)).sessionToken.name).toBe(
		`__Secure-${AUTH_COOKIE_PREFIX}.session_token`,
	);
});

test("local HTTP API and production app read the same session cookie", () => {
	for (const baseURL of [
		"http://localhost:3001",
		"http://127.0.0.1:3001",
		"http://[::1]:3001",
	]) {
		const options = (production: boolean) => ({
			baseURL,
			advanced: {
				cookiePrefix: AUTH_COOKIE_PREFIX,
				useSecureCookies: secureAuthCookies(baseURL, production),
			},
		});
		const api = getCookies(options(false)).sessionToken;
		const app = getCookies(options(true)).sessionToken;
		expect(app.name).toBe(api.name);
		expect(app.name).toBe(`${AUTH_COOKIE_PREFIX}.session_token`);
		expect(app.attributes.secure).toBe(false);
	}
});

test("HTTPS and production remote origins retain secure cookies", () => {
	for (const production of [false, true]) {
		expect(secureAuthCookies("https://crm.example.com", production)).toBe(true);
		expect(secureAuthCookies("https://localhost:3001", production)).toBe(true);
	}
	expect(secureAuthCookies("http://crm.example.com", true)).toBe(true);
	expect(secureAuthCookies("http://localhost.example.com", true)).toBe(true);
});
