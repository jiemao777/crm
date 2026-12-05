import { describe, expect, it } from "bun:test";
import {
	isCrmMailTrackingImage,
	stripCrmMailTrackingImages,
} from "@crm/ui/lib/email-html";

const token = "a1".repeat(24);

describe("CRM mail tracking image recognition", () => {
	it("recognizes absolute, same-origin and protocol-relative tracking URLs", () => {
		for (const source of [
			`https://tracking.example.test/api/mail-tracking/open/${token}.gif`,
			`/api/mail-tracking/open/${token}.gif`,
			`//tracking.example.test/api/mail-tracking/open/${token}.gif`,
			`http://localhost:3000/api/mail-tracking/open/${token}.gif`,
		]) {
			expect(isCrmMailTrackingImage(source)).toBe(true);
		}
	});

	it("recognizes encoded paths, query strings and normalized paths", () => {
		for (const source of [
			`https://tracking.example.test/api/mail-tracking/open/${token}.gif?cache=1#mail`,
			`https://tracking.example.test/%61pi/mail-tracking/open/${token}.gif`,
			`https://tracking.example.test/images/../api/mail-tracking/open/${token}.gif`,
		]) {
			expect(isCrmMailTrackingImage(source)).toBe(true);
		}
	});

	it("preserves regular remote images, attachments and other tracking providers", () => {
		for (const source of [
			"https://example.test/logo.png",
			"/api/mail/attachments/attachment-1?preview=1",
			`https://other-tracking.test/open/${token}.gif`,
			`https://example.test/not-api/mail-tracking/open/${token}.gif`,
			`data:image/gif;base64,${token}`,
			"cid:logo@example.test",
		]) {
			expect(isCrmMailTrackingImage(source)).toBe(false);
		}
	});

	it("requires the complete product path and exactly 48 hexadecimal token characters", () => {
		for (const source of [
			`/api/mail-tracking/open/${token.slice(1)}.gif`,
			`/api/mail-tracking/open/${token}0.gif`,
			`/api/mail-tracking/open/${"g".repeat(48)}.gif`,
			`/api/mail-tracking/open/${token}.gif/preview`,
			`/api/mail-tracking/open/${token}.png`,
			`https://example.test/%XX/api/mail-tracking/open/${token}.gif`,
			`file:///api/mail-tracking/open/${token}.gif`,
		]) {
			expect(isCrmMailTrackingImage(source)).toBe(false);
		}
	});
});

describe("CRM mail tracking images before HTML parsing", () => {
	it("removes tracked images before a DOM parser could load them", () => {
		const html = `<p>Message</p><img src="https://tracking.example.test/api/mail-tracking/open/${token}.gif" width="1" height="1"><blockquote><IMG ALT='Old > quoted mail' SRC='/api/mail-tracking/open/${token}.gif'></blockquote><img src=/api/mail-tracking/open/${token}.gif>`;
		expect(stripCrmMailTrackingImages(html)).toBe(
			"<p>Message</p><blockquote></blockquote>",
		);
	});

	it("decodes entity paths before matching the product endpoint", () => {
		for (const source of [
			`&#x2f;api&#47;mail-tracking/open/${token}.gif`,
			`&sol;api&sol;mail-tracking/open/${token}&period;gif`,
			`https&colon;&sol;&sol;tracking.example.test/api/mail-tracking/open/${token}.gif?first=1&amp;second=2`,
		]) {
			expect(stripCrmMailTrackingImages(`<img src="${source}">`)).toBe("");
		}
	});

	it("preserves ordinary images and product URL text in unrelated attributes", () => {
		const endpoint = `/api/mail-tracking/open/${token}.gif`;
		const html = `<img src="https://example.test/logo.png"><img data-src="${endpoint}" src="cid:logo@example.test"><img title="src='${endpoint}'" src="https://example.test/logo.png"><a href="${endpoint}">Link</a>`;
		expect(stripCrmMailTrackingImages(html)).toBe(html);
	});

	it("uses the first actual source attribute and preserves malformed URLs", () => {
		const endpoint = `/api/mail-tracking/open/${token}.gif`;
		const ordinaryFirst = `<img src="https://example.test/logo.png" src="${endpoint}">`;
		expect(stripCrmMailTrackingImages(ordinaryFirst)).toBe(ordinaryFirst);
		expect(
			stripCrmMailTrackingImages(
				`<img src="${endpoint}" src="https://example.test/logo.png">`,
			),
		).toBe("");
		const malformed = `<img src="https://example.test/%XX/api/mail-tracking/open/${token}.gif">`;
		expect(stripCrmMailTrackingImages(malformed)).toBe(malformed);
	});
});
