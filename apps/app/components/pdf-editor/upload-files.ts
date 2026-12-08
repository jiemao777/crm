import { PDF_TOOL_ERROR_CODES } from "@crm/db/pdf-tools-contracts";
import type { TranslationKey } from "@/lib/i18n-core";

export type UploadStatus =
	| { state: "waiting" | "success" }
	| { state: "uploading"; percent: number }
	| { state: "failed"; reason: TranslationKey };

function upload(file: File, progress: (percent: number) => void) {
	return new Promise<void>((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		xhr.open("POST", "/api/pdf-tools/upload");
		xhr.responseType = "json";
		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable && event.total > 0)
				progress(Math.round((event.loaded * 100) / event.total));
		};
		xhr.onerror =
			xhr.onabort =
			xhr.ontimeout =
				() => reject(new Error("NETWORK"));
		xhr.onload = () => {
			if (xhr.status >= 200 && xhr.status < 300) resolve();
			else
				reject(
					new Error(
						xhr.response?.code ??
							(xhr.status === 413 ? "PDF_TOO_LARGE" : "SERVER"),
					),
				);
		};
		const body = new FormData();
		body.append("file", file);
		xhr.send(body);
	});
}

export async function uploadFiles(
	files: File[],
	maxBytes: number,
	update: (index: number, status: UploadStatus) => void,
	send = upload,
) {
	let uploaded = 0;
	for (const [index, file] of files.entries()) {
		try {
			if (file.size > maxBytes) throw new Error("PDF_TOO_LARGE");
			const progress = (percent: number) =>
				update(index, { state: "uploading", percent });
			progress(0);
			await send(file, progress);
			update(index, { state: "success" });
			uploaded++;
		} catch (error) {
			const message = error instanceof Error ? error.message : "";
			const code = PDF_TOOL_ERROR_CODES.find((value) => value === message);
			const reason = code
				? (`pdfEditor.${code}` as const)
				: message === "NETWORK"
					? "pdfTools.networkFailure"
					: "pdfTools.serverFailure";
			update(index, { state: "failed", reason });
		}
	}
	return uploaded;
}
