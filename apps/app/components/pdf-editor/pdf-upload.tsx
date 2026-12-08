"use client";

import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
	CardDescription,
} from "@crm/ui/components/card";
import { Input } from "@crm/ui/components/input";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { failureMessage } from "./pdf-tool-client";

function upload(file: File, progress: (percent: number) => void) {
	return new Promise<void>((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		xhr.open("POST", "/api/pdf-tools/upload");
		xhr.responseType = "json";
		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable)
				progress(Math.round((event.loaded * 100) / event.total));
		};
		xhr.onerror = () => reject(new Error("upload"));
		xhr.onload = () =>
			xhr.status >= 200 && xhr.status < 300
				? resolve()
				: reject(new Error(xhr.response?.code));
		const body = new FormData();
		body.append("file", file);
		xhr.send(body);
	});
}

export function PdfUpload({
	maxBytes,
	onUploaded,
}: {
	maxBytes: number;
	onUploaded: () => Promise<unknown>;
}) {
	const { t, language } = useLanguage();
	const lock = useRef(false);
	const [busy, setBusy] = useState(false);
	const [progress, setProgress] = useState("");
	const [errors, setErrors] = useState<string[]>([]);
	async function receive(files: File[]) {
		if (lock.current || !files.length) return;
		lock.current = true;
		setBusy(true);
		setErrors([]);
		let count = 0;
		try {
			for (const file of files) {
				const update = (percent: number) =>
					setProgress(t("pdfTools.progress", { name: file.name, percent }));
				update(0);
				try {
					if (file.size > maxBytes) throw new Error("PDF_TOO_LARGE");
					await upload(file, update);
					count++;
				} catch (error) {
					setErrors((previous) => [
						...previous,
						file.name + " · " + failureMessage(error, language),
					]);
				}
			}
			if (count) await onUploaded();
			setProgress(t("pdfTools.uploaded", { count }));
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	return (
		<Card
			onDragOver={(event) => event.preventDefault()}
			onDrop={(event) => {
				event.preventDefault();
				void receive(Array.from(event.dataTransfer.files));
			}}
		>
			<CardHeader>
				<CardTitle>{t("pdfTools.upload")}</CardTitle>
				<CardDescription>{t("pdfTools.drop")}</CardDescription>
			</CardHeader>
			<CardContent>
				<Input
					type="file"
					multiple
					accept=".pdf,application/pdf"
					aria-label={t("pdfTools.upload")}
					disabled={busy}
					onChange={(event) => {
						void receive(Array.from(event.target.files ?? []));
						event.target.value = "";
					}}
				/>
				<p role="status">{progress}</p>
				{errors.length > 0 && (
					<ul role="alert">
						{errors.map((error, index) => (
							<li key={index}>{error}</li>
						))}
					</ul>
				)}
			</CardContent>
		</Card>
	);
}
