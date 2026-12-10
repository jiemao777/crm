import { expect, test } from "bun:test";
import { GET } from "../app/api/[...path]/route";

test.each([
	"/api/mail/attachments/test",
	"/api/mail/attachments/draft/draft%20id/attachment/test",
	"/api/payment-request-documents/parent/test",
	"/api/supplier-documents/parent/test",
])(
	"PDF preview at %s preserves upstream access and the original download",
	async (path) => {
		const original = globalThis.fetch;
		const headers = {
			"content-type": "application/pdf",
			"content-disposition": "inline; filename=test.pdf",
			"cache-control": "private, no-store",
		};
		const pdf = "%PDF-1.4";
		let upstreamResponse = new Response(pdf, { headers });
		globalThis.fetch = Object.assign(async () => upstreamResponse, {
			preconnect: original.preconnect,
		});
		const url = `http://localhost${path}`;
		const previewRequest = new Request(`${url}?preview=1&format=base64`);
		try {
			const response = await GET(previewRequest);
			expect(response.headers.get("content-type")).toBe("application/json");
			expect(response.headers.get("content-disposition")).toBeNull();
			expect(response.headers.get("cache-control")).toBe("private, no-store");
			expect(await response.json()).toEqual({ data: btoa(pdf) });
			upstreamResponse = new Response(pdf, { headers });
			const regular = await GET(new Request(`${url}?preview=1`));
			expect(regular.headers.get("content-disposition")).toBe(
				headers["content-disposition"],
			);
			expect(await regular.text()).toBe(pdf);
			upstreamResponse = new Response(pdf, {
				headers: {
					...headers,
					"content-disposition": "attachment; filename=test.pdf",
				},
			});
			const download = await GET(new Request(url));
			expect(download.headers.get("content-disposition")).toStartWith(
				"attachment;",
			);
			expect(await download.text()).toBe(pdf);
			upstreamResponse = Response.json(
				{ message: "Forbidden" },
				{ status: 403 },
			);
			const denied = await GET(previewRequest);
			expect(denied.status).toBe(403);
			expect(await denied.json()).toEqual({ message: "Forbidden" });
		} finally {
			globalThis.fetch = original;
		}
	},
);

test.each([
	["application/octet-stream", "%PDF-1.7", true],
	["application/octet-stream", "unrelated file", false],
	["image/png", "image bytes", false],
])(
	"draft PDF preview preserves non-PDF payloads (%s, %s)",
	async (mime, content, isPdf) => {
		const original = globalThis.fetch;
		const url =
			"http://localhost/api/mail/attachments/draft/draft-id/attachment/file-id?preview=1&format=base64";
		const headers = {
			"content-type": mime,
			"content-disposition": "attachment; filename=report.pdf",
			"cache-control": "private, no-store",
		};
		globalThis.fetch = Object.assign(
			async (target: string | URL | Request, init?: RequestInit) => {
				const forwarded = new URL(String(target));
				expect(forwarded.pathname + forwarded.search).toBe(
					new URL(url).pathname + new URL(url).search,
				);
				expect(new Headers(init?.headers).get("cookie")).toBe(
					"session=example",
				);
				return new Response(content, { headers });
			},
			{ preconnect: original.preconnect },
		);
		try {
			const response = await GET(
				new Request(url, { headers: { cookie: "session=example" } }),
			);
			expect(response.headers.get("cache-control")).toBe("private, no-store");
			if (isPdf) {
				expect(response.headers.get("content-type")).toBe("application/json");
				expect(response.headers.get("content-disposition")).toBeNull();
				expect(await response.json()).toEqual({ data: btoa(content) });
			} else {
				expect(response.headers.get("content-type")).toBe(mime);
				expect(response.headers.get("content-disposition")).toBe(
					headers["content-disposition"],
				);
				expect(await response.text()).toBe(content);
			}
		} finally {
			globalThis.fetch = original;
		}
	},
);
