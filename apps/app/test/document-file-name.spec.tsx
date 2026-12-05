import { expect, test } from "bun:test";
import {
	DocumentFileName,
	documentFileKind,
} from "@crm/ui/components/document-file-name";
import { renderToStaticMarkup } from "react-dom/server";

test("recognizes actual extensions without case sensitivity", () => {
	for (const [name, kind] of [
		["合同.PDF", "pdf"],
		["image.JPEG", "image"],
		["quote.xlsx", "spreadsheet"],
		["archive.tar.gz", "archive"],
		["note.docx", "document"],
		["no extension", "file"],
		["pdf", "file"],
		["report.pdf.exe", "file"],
	] as const) {
		expect(documentFileKind(name)).toBe(kind);
	}
});

test("preserves and escapes business filenames with decorative icons", () => {
	const html = renderToStaticMarkup(
		<DocumentFileName name="客户 & <附件>.PDF" />,
	);
	expect(html).toContain('data-kind="pdf"');
	expect(html).toContain('aria-hidden="true"');
	expect(html).toContain("客户 &amp; &lt;附件&gt;.PDF");
	expect(html).not.toContain("<附件>");
});
