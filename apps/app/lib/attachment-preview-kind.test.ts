import { expect, test } from "bun:test";
import { attachmentPreviewKind } from "./attachment-preview-kind";

test.each([
	["report", "Application/PDF; charset=binary", "pdf"],
	["report.pdf", null, "pdf"],
	["report.PDF", "", "pdf"],
	["report.PdF", "application/octet-stream", "pdf"],
	["report.pdf.exe", "application/octet-stream", "unsupported"],
	["report.pdf", "text/html", "unsupported"],
	["report.pdf", "image/png", "image"],
	["notes.txt", "text/plain", "text"],
])("selects the preview for %s (%s)", (filename, mimeType, expected) => {
	expect(attachmentPreviewKind({ filename, mimeType })).toBe(expected);
});
