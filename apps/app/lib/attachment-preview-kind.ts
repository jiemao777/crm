export function attachmentPreviewKind({
	filename,
	mimeType,
}: {
	filename: string;
	mimeType: string | null;
}) {
	const mime = mimeType?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
	if (mime.startsWith("image/")) return "image";
	if (mime === "text/plain") return "text";
	if (
		mime === "application/pdf" ||
		((mime === "" || mime === "application/octet-stream") &&
			/\.pdf$/i.test(filename))
	) {
		return "pdf";
	}
	return "unsupported";
}
