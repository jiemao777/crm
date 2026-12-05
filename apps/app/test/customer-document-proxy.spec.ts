import { expect, test } from "bun:test";
import { POST } from "../app/api/[...path]/route";

test("document upload proxy forwards multipart bodies and cancellation", async () => {
	const original = globalThis.fetch;
	let forwarded: RequestInit | undefined;
	let target: string | undefined;
	globalThis.fetch = Object.assign(
		async (input: string | URL | Request, init?: RequestInit) => {
			target = String(input);
			forwarded = init;
			return Response.json({ id: "document" });
		},
		{ preconnect: original.preconnect },
	);
	const cancellation = new AbortController();
	const form = new FormData();
	form.append("file", new Blob(["body"]), "test.txt");
	const request = new Request(
		"http://localhost/api/customer-documents/private/customer?folderId=folder",
		{
			method: "POST",
			body: form,
			signal: cancellation.signal,
		},
	);
	try {
		const response = await POST(request);
		expect(response.status).toBe(200);
		expect(target).toEndWith(
			"/api/customer-documents/private/customer?folderId=folder",
		);
		expect(forwarded?.body).toBe(request.body);
		expect(forwarded?.signal).toBe(request.signal);
		expect(new Headers(forwarded?.headers).get("content-type")).toStartWith(
			"multipart/form-data; boundary=",
		);
		cancellation.abort();
		expect(forwarded?.signal?.aborted).toBe(true);
	} finally {
		globalThis.fetch = original;
	}
});
