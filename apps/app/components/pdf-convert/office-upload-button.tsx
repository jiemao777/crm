"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Spinner } from "@crm/ui/components/spinner";
import { CircleAlert, Upload } from "lucide-react";
import { useRef, useState } from "react";
import {
	OFFICE_FILE_EXTENSIONS,
	validateOfficeFile,
} from "./phase-three-client";
import { phaseThreeErrorMessageFromError } from "./phase-three-errors";

export function OfficeUploadButton({
	enabled,
	onUpload,
	onJobStarted,
}: {
	enabled: boolean;
	onUpload: (file: File) => Promise<{ jobId: string }>;
	onJobStarted?: (jobId: string) => void;
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	if (!enabled) return null;

	async function handleFile(file: File | undefined) {
		if (!file) return;
		const invalid = validateOfficeFile(file);
		if (invalid) {
			setError(invalid);
			return;
		}
		setBusy(true);
		setError("");
		try {
			const { jobId } = await onUpload(file);
			onJobStarted?.(jobId);
		} catch (cause) {
			setError(phaseThreeErrorMessageFromError(cause));
		} finally {
			setBusy(false);
			if (inputRef.current) inputRef.current.value = "";
		}
	}

	return (
		<div className="flex flex-col gap-2">
			<input
				ref={inputRef}
				type="file"
				accept={OFFICE_FILE_EXTENSIONS.join(",")}
				className="hidden"
				disabled={busy}
				onChange={(event) => void handleFile(event.target.files?.[0])}
			/>
			<Button
				type="button"
				variant="outline"
				disabled={busy}
				onClick={() => inputRef.current?.click()}
			>
				{busy ? (
					<Spinner aria-label="正在上传并转换" />
				) : (
					<Upload aria-hidden="true" />
				)}
				{busy ? "正在上传并转换…" : "上传 Office 文件"}
			</Button>
			{error ? (
				<Alert variant="destructive">
					<CircleAlert aria-hidden="true" />
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			) : null}
		</div>
	);
}
