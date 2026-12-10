import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { API_URL } from "@/lib/env";

function decode(buf: Buffer, encoding: string | null): Buffer {
	const enc = (encoding ?? "").toLowerCase();
	try {
		if (enc.includes("br")) return brotliDecompressSync(buf);
		if (enc.includes("gzip")) return gunzipSync(buf);
		if (enc.includes("deflate")) return inflateSync(buf);
	} catch {}
	return buf;
}

async function handler(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const target = `${API_URL}${url.pathname}${url.search}`;

	const headers = new Headers(request.headers);
	for (const header of [
		"host",
		"x-forwarded-host",
		"x-forwarded-proto",
		"x-forwarded-for",
		"forwarded",
		"transfer-encoding",
		"connection",
		"keep-alive",
		"content-length",
		"expect",
	]) {
		headers.delete(header);
	}

	const init: RequestInit & { duplex?: "half" } = {
		method: request.method,
		headers,
		redirect: "manual",
		signal: request.signal,
	};

	if (request.method !== "GET" && request.method !== "HEAD") {
		init.body = request.body;
		init.duplex = "half";
	}

	const upstream = await fetch(target, init).catch((error) => {
		console.error(
			`API proxy: ${API_URL} is not reachable for ${request.method} ${url.pathname}.`,
			error,
		);
		return null;
	});
	if (!upstream || upstream.status === 502) {
		void upstream?.body?.cancel().catch(() => {});
		return Response.json(
			{ error: "The API is temporarily unavailable." },
			{ status: 502 },
		);
	}

	const responseHeaders = new Headers(upstream.headers);
	for (const header of [
		"transfer-encoding",
		"connection",
		"content-encoding",
		"content-length",
	]) {
		responseHeaders.delete(header);
	}

	const setCookies = upstream.headers.getSetCookie?.() ?? [];
	if (setCookies.length > 0) {
		responseHeaders.delete("set-cookie");
		for (const cookie of setCookies) {
			responseHeaders.append("set-cookie", cookie);
		}
	}

	if (
		upstream.headers.get("content-type")?.includes("text/event-stream") ||
		(url.pathname.startsWith("/api/trpc/") &&
			request.headers.get("trpc-accept") === "application/jsonl")
	) {
		return new Response(upstream.body, {
			status: upstream.status,
			statusText: upstream.statusText,
			headers: responseHeaders,
		});
	}

	const raw = Buffer.from(await upstream.arrayBuffer());
	const body = decode(raw, upstream.headers.get("content-encoding"));
	const draftAttachment =
		/^\/api\/mail\/attachments\/draft\/[^/]+\/attachment\/[^/]+$/.test(
			url.pathname,
		);
	const mime = responseHeaders.get("content-type")?.toLowerCase();
	if (
		request.method === "GET" &&
		upstream.status === 200 &&
		(draftAttachment ||
			/^\/api\/mail\/attachments\/[^/]+$/.test(url.pathname) ||
			/^\/api\/pdf-tools\/files\/[^/]+$/.test(url.pathname) ||
			/^\/api\/(payment-request|supplier)-documents\/[^/]+\/[^/]+$/.test(
				url.pathname,
			) ||
			/^\/api\/customer-documents\/(private|public)\/[^/]+\/[^/]+$/.test(
				url.pathname,
			)) &&
		url.searchParams.get("preview") === "1" &&
		url.searchParams.get("format") === "base64" &&
		(mime === "application/pdf" ||
			(draftAttachment &&
				mime === "application/octet-stream" &&
				body.subarray(0, 1024).includes("%PDF-")))
	) {
		responseHeaders.delete("content-disposition");
		responseHeaders.set("content-type", "application/json");
		return Response.json(
			{ data: body.toString("base64") },
			{ headers: responseHeaders },
		);
	}
	const responseBody: BodyInit | null =
		request.method === "HEAD" ||
		upstream.status === 204 ||
		upstream.status === 304
			? null
			: new Blob([new Uint8Array(body)]);

	return new Response(responseBody, {
		status: upstream.status,
		statusText: upstream.statusText,
		headers: responseHeaders,
	});
}

export {
	handler as DELETE,
	handler as GET,
	handler as HEAD,
	handler as OPTIONS,
	handler as PATCH,
	handler as POST,
	handler as PUT,
};
