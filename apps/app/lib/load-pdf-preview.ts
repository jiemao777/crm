export async function pdfPreviewBytes(url: string, signal?: AbortSignal) {
	const endpoint = new URL(url, window.location.origin);
	endpoint.searchParams.set("preview", "1");
	endpoint.searchParams.set("format", "base64");
	const response = await fetch(endpoint, { signal });
	if (!response.ok)
		throw new Error(
			(await response.json().catch(() => null))?.code ??
				"PDF preview unavailable",
		);
	const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
	if (contentType.includes("application/json")) {
		const result: { data?: unknown } = await response.json();
		if (typeof result.data !== "string") throw new Error("Invalid PDF preview");
		return Uint8Array.from(atob(result.data), (character) =>
			character.charCodeAt(0),
		);
	}
	return new Uint8Array(await response.arrayBuffer());
}
export async function loadPdfPreview(url: string, signal: AbortSignal) {
	const [{ getDocument, GlobalWorkerOptions }, data] = await Promise.all([
		import("pdfjs-dist"),
		pdfPreviewBytes(url, signal),
	]);
	signal.throwIfAborted();
	GlobalWorkerOptions.workerSrc = new URL(
		"pdfjs-dist/build/pdf.worker.min.mjs",
		import.meta.url,
	).href;
	return getDocument({
		data,
		enableXfa: false,
	});
}
