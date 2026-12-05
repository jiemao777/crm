import { expect, test } from "bun:test";
import { GET } from "../app/api/[...path]/route";

test("query proxy delivers completed batch entries before the slow entry finishes", async () => {
	const original = globalThis.fetch;
	let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			streamController = controller;
			controller.enqueue(encoder.encode('{"fast":"ready"}\n'));
		},
	});
	let forwarded: RequestInit | undefined;
	globalThis.fetch = Object.assign(
		async (_input: string | URL | Request, init?: RequestInit) => {
			forwarded = init;
			return new Response(stream, {
				headers: {
					"content-type": "application/json",
					"set-cookie": "session=renewed; HttpOnly",
				},
			});
		},
		{ preconnect: original.preconnect },
	);
	const cancellation = new AbortController();
	let response: Response | undefined;
	let clearDeadline: (() => void) | undefined;
	try {
		const pending = GET(
			new Request("http://localhost/api/trpc/fast,slow?batch=1", {
				headers: { "trpc-accept": "application/jsonl" },
				signal: cancellation.signal,
			}),
		);
		response = await Promise.race([
			pending,
			new Promise<undefined>((resolve) => {
				const deadline = setTimeout(resolve, 200);
				clearDeadline = () => clearTimeout(deadline);
			}),
		]);
		expect(response).toBeDefined();
		const reader = response?.body?.getReader();
		expect(reader).toBeDefined();
		expect(new TextDecoder().decode((await reader?.read())?.value)).toBe(
			'{"fast":"ready"}\n',
		);
		expect(response?.headers.get("set-cookie")).toContain("session=renewed");
		expect(new Headers(forwarded?.headers).get("trpc-accept")).toBe(
			"application/jsonl",
		);
		streamController?.enqueue(encoder.encode('{"slow":"ready"}\n'));
		expect(new TextDecoder().decode((await reader?.read())?.value)).toBe(
			'{"slow":"ready"}\n',
		);
		cancellation.abort();
		expect(forwarded?.signal?.aborted).toBe(true);
	} finally {
		clearDeadline?.();
		streamController?.close();
		globalThis.fetch = original;
	}
});
