import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@crm/ui/components/button";
import type { PdfSourceObject } from "@crm/db/pdf-tools-contracts";
import { useLanguage } from "@/lib/i18n";
import { failureMessage } from "./pdf-tool-client";

export type ObjectOcr = {
	start: (object: PdfSourceObject) => Promise<{ id: string }>;
	status: (
		taskId: string,
	) => Promise<{ state: string; prefill: string | null; error: string } | null>;
};
export function ObjectOcrPrefill({
	api,
	object,
	onText,
	empty,
}: {
	empty: boolean;
	api: ObjectOcr;
	object: PdfSourceObject;
	onText: (text: string) => void;
}) {
	const { t, language } = useLanguage();
	const [task, setTask] = useState(""),
		[starting, setStarting] = useState(false),
		[error, setError] = useState("");
	const result = useQuery({
		queryKey: ["pdf-object-ocr", task],
		enabled: !!task,
		queryFn: () => api.status(task),
		refetchInterval: (q) =>
			q.state.data && ["queued", "processing"].includes(q.state.data.state)
				? 1200
				: false,
	});
	const status = result.data?.state,
		pending =
			starting ||
			(!!task &&
				!result.isError &&
				(result.isPending || status === "queued" || status === "processing"));
	const prefill = result.data?.prefill;
	const applied = useRef("");
	useEffect(() => {
		if (prefill && applied.current !== task) {
			applied.current = task;
			if (empty) onText(prefill);
		}
	}, [task, prefill, empty, onText]);
	async function recognize() {
		setStarting(true);
		setError("");
		try {
			setTask((await api.start(object)).id);
		} catch (cause) {
			setError(failureMessage(cause, language));
		} finally {
			setStarting(false);
		}
	}
	return (
		<>
			<Button
				variant="outline"
				disabled={pending}
				aria-label={t("pdfEditor.prefill")}
				onClick={() => (prefill ? onText(prefill) : void recognize())}
			>
				{t(
					pending
						? "common.loading"
						: prefill
							? "pdfEditor.useRecognition"
							: "pdfEditor.prefill",
				)}
			</Button>
			{error && <p role="alert">{error}</p>}
			{(result.isError ||
				result.data === null ||
				status === "failed" ||
				status === "cancelled") && (
				<p role="alert">{t("pdfEditor.OCR_FAILED")}</p>
			)}
			{status === "completed" && !prefill && (
				<p role="status">{t("pdfEditor.noRecognition")}</p>
			)}
		</>
	);
}
