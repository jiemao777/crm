import { expect, test } from "bun:test";
import {
	createMailPushRegistration,
	urlBase64ToUint8Array,
} from "../lib/mail-push";

function toBase64Url(bytes: Uint8Array) {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
}

test("a VAPID application server key survives base64url decoding", () => {
	const key = new Uint8Array(65);
	key[0] = 4;
	for (let index = 1; index < key.length; index += 1) key[index] = index * 7;
	const decoded = urlBase64ToUint8Array(toBase64Url(key));
	expect(decoded).toHaveLength(65);
	expect([...decoded]).toEqual([...key]);
});

test("URL-safe characters and stripped padding decode like standard base64", () => {
	const bytes = new Uint8Array([251, 239, 190, 1, 2, 63]);
	const standard = btoa(String.fromCharCode(...bytes));
	const url = standard
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
	expect(url === standard).toBe(false);
	expect([...urlBase64ToUint8Array(url)]).toEqual([...bytes]);
	expect([...urlBase64ToUint8Array("AAAA")]).toEqual([0, 0, 0]);
});

test("registration stops quietly when the environment has no service worker", async () => {
	let saved = 0;
	const registration = createMailPushRegistration({
		slug: "okki-test",
		publicKey: async () => "key",
		save: async () => {
			saved += 1;
		},
		forget: async () => undefined,
	});
	const stop = registration.subscribe(() => {});
	await Promise.resolve();
	await Promise.resolve();
	stop();
	expect(saved).toBe(0);
});
