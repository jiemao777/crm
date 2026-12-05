export function stripOwnMailTrackingPixels(
	html: string | null | undefined,
	tokens: readonly string[],
) {
	if (!html || !tokens.length) return html ?? null;
	const paths = new Set(
		tokens.map((token) => `/api/mail-tracking/open/${token}.gif`),
	);
	return html.replace(/<img\b[^>]*>/gi, (tag) => {
		const src = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
		if (!src) return tag;
		try {
			const url = new URL(src[1] ?? src[2] ?? src[3] ?? "");
			return paths.has(url.pathname) ? "" : tag;
		} catch {
			return tag;
		}
	});
}
