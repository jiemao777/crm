"use client";

import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import {
	FileDropZone,
	FileUploadResult,
	FileUploadResults,
} from "@crm/ui/components/file-drop-zone";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { uploadFiles, type UploadStatus } from "./upload-files";

export function PdfUpload({
	maxBytes,
	onUploaded,
}: {
	maxBytes: number;
	onUploaded: () => Promise<unknown>;
}) {
	const { t } = useLanguage();
	const lock = useRef(false);
	const [busy, setBusy] = useState(false);
	const [rows, setRows] = useState<{ name: string; status: UploadStatus }[]>(
		[],
	);
	const [refreshFailed, setRefreshFailed] = useState(false);
	async function receive(files: File[]) {
		if (lock.current || !files.length) return;
		lock.current = true;
		setBusy(true);
		setRefreshFailed(false);
		setRows(files.map(({ name }) => ({ name, status: { state: "waiting" } })));
		try {
			const count = await uploadFiles(files, maxBytes, (index, status) => {
				setRows((previous) =>
					previous.map((row, i) => (i === index ? { ...row, status } : row)),
				);
			});
			if (count) await onUploaded().catch(() => setRefreshFailed(true));
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	function statusText(status: UploadStatus) {
		switch (status.state) {
			case "waiting":
				return t("pdfTools.waiting");
			case "uploading":
				return t("pdfTools.progress", { percent: status.percent });
			case "success":
				return t("pdfTools.uploaded");
			case "failed":
				return t("pdfTools.uploadFailed", { reason: t(status.reason) });
		}
	}
	return (
		<Card>
			<CardHeader>
				<CardTitle>{t("pdfTools.upload")}</CardTitle>
			</CardHeader>
			<CardContent>
				<FileDropZone
					accept=".pdf,application/pdf"
					label={t("pdfTools.drop")}
					dropLabel={t("pdfTools.release")}
					hint={t("pdfTools.uploadLimit", { size: maxBytes / (1024 * 1024) })}
					disabled={busy}
					onFiles={receive}
				/>
				<FileUploadResults>
					{rows.map(({ name, status }, index) => (
						<FileUploadResult
							key={index}
							name={name}
							status={statusText(status)}
						/>
					))}
				</FileUploadResults>
				{refreshFailed && <p role="alert">{t("pdfTools.refreshFailed")}</p>}
			</CardContent>
		</Card>
	);
}
