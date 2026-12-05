export function mailReturnPath(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const normalized = value.replace(/\r?\n[ \t]+/g, " ").trim();
	if (!normalized || normalized.length > 1024 || /[\r\n\0]/.test(normalized))
		return null;
	return normalized;
}

export function isAutomaticMail(
	autoSubmitted: unknown,
	precedence: unknown,
): boolean {
	return (
		(typeof autoSubmitted === "string" &&
			!!autoSubmitted.trim() &&
			autoSubmitted.split(";", 1)[0]?.trim().toLowerCase() !== "no") ||
		(typeof precedence === "string" &&
			/^(bulk|junk|list)$/i.test(precedence.trim()))
	);
}
