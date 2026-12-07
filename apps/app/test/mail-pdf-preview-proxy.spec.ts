import { expect, test } from "bun:test";
import { GET } from "../app/api/[...path]/route";

test.each([
	"/api/mail/attachments/test",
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
