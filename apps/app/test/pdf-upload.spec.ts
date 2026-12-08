import { expect, test } from "bun:test";
import {
	uploadFiles,
	type UploadStatus,
} from "../components/pdf-editor/upload-files";

test("a mixed batch reports progress and a separate result for each file, including duplicate names", async () => {
	const file = (content: string) => new File([content], "合同.pdf");
	const files = [file("oversize"), file("bad"), file("good")];
	const events: [number, UploadStatus][] = [];
	const sent: File[] = [];
	const count = await uploadFiles(
		files,
		4,
		(i, state) => events.push([i, state]),
		async (item, progress) => {
			sent.push(item);
			progress(50);
			progress(100);
			if (item === files[1]) throw new Error("PDF_DAMAGED");
		},
	);
	expect(count).toBe(1);
	expect(sent).toEqual(files.slice(1));
	expect(events).toEqual([
		[0, { state: "failed", reason: "pdfEditor.PDF_TOO_LARGE" }],
		[1, { state: "uploading", percent: 0 }],
		[1, { state: "uploading", percent: 50 }],
		[1, { state: "uploading", percent: 100 }],
		[1, { state: "failed", reason: "pdfEditor.PDF_DAMAGED" }],
		[2, { state: "uploading", percent: 0 }],
		[2, { state: "uploading", percent: 50 }],
		[2, { state: "uploading", percent: 100 }],
		[2, { state: "success" }],
	]);
});
