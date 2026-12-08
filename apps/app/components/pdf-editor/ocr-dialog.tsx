import { PDF_OCR_MAX_PAGES } from "@crm/db/pdf-tools-contracts";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import type { SourceFile } from "../pdf-organizer/page-plan";
import { failureMessage } from "./pdf-tool-client";
import { pdfToolErrorMessage } from "./pdf-tool-errors";

export function OcrDialog({
	file,
	open,
	onClose,
	refresh,
}: {
	file: SourceFile;
	open: boolean;
	onClose: () => void;
	refresh: () => Promise<void>;
}) {
	const { t, language } = useLanguage();
	const trpc = useTRPC(),
		api = useTRPCClient().pdfTools;
	const [start, setStart] = useState("1"),
		[end, setEnd] = useState(
			String(Math.min(file.pageCount, PDF_OCR_MAX_PAGES)),
		);
	const [force, setForce] = useState(false),
		[error, setError] = useState(""),
		[busy, setBusy] = useState(false);
	const status = useQuery(
		trpc.pdfTools.ocrStatus.queryOptions(
			{ fileId: file.id },
			{
				refetchInterval: (q) =>
					["queued", "processing"].includes(q.state.data?.state ?? "")
						? 1500
						: false,
			},
		),
	);
	const task = status.data;
	const active = task?.state === "queued" || task?.state === "processing";
	const notified = useRef("");
	useEffect(() => {
		if (task?.state === "completed" && notified.current !== task.id) {
			notified.current = task.id;
			void refresh().catch(() => setError(t("pdfTools.refreshFailed")));
		}
	}, [task, refresh, t]);
	async function submit(cancel: boolean) {
		setBusy(true);
		setError("");
		try {
			if (cancel && task) await api.cancelOcr.mutate({ taskId: task.id });
			else {
				const first = Number(start),
					last = Number(end);
				if (
					!Number.isInteger(first) ||
					!Number.isInteger(last) ||
					first < 1 ||
					last < first ||
					last > file.pageCount ||
					last - first + 1 > PDF_OCR_MAX_PAGES
				)
					throw new Error("OCR_PAGE_LIMIT");
				const input = {
					fileId: file.id,
					baseSha256: file.sha256,
					start: first - 1,
					end: last - 1,
					force,
				};
				try {
					await api.startOcr.mutate(input);
				} catch (cause) {
					if (!(cause instanceof Error) || cause.message !== "PDF_SIGNED")
						throw cause;
					if (!window.confirm(pdfToolErrorMessage("PDF_SIGNED", language)))
						return;
					await api.startOcr.mutate({
						...input,
						acknowledgeSignatureLoss: true,
					});
				}
			}
			await Promise.all([status.refetch(), refresh()]);
		} catch (cause) {
			setError(failureMessage(cause, language));
		} finally {
			setBusy(false);
		}
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(value) => {
				if (!value) onClose();
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("pdfOcr.title")}</DialogTitle>
					<DialogDescription>
						{t("pdfOcr.hint", { name: file.name, max: PDF_OCR_MAX_PAGES })}
					</DialogDescription>
				</DialogHeader>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor="ocr-first">{t("pdfOcr.start")}</FieldLabel>
						<Input
							id="ocr-first"
							type="number"
							min={1}
							max={file.pageCount}
							disabled={active || busy}
							value={active ? task.start + 1 : start}
							onChange={(e) => setStart(e.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor="ocr-last">{t("pdfOcr.end")}</FieldLabel>
						<Input
							id="ocr-last"
							type="number"
							min={1}
							max={file.pageCount}
							disabled={active || busy}
							value={active ? task.end + 1 : end}
							onChange={(e) => setEnd(e.target.value)}
						/>
					</Field>
					<Field orientation="horizontal">
						<Checkbox
							id="ocr-force"
							checked={active ? task.force : force}
							disabled={active || busy}
							onCheckedChange={(v) => setForce(v === true)}
						/>
						<FieldLabel htmlFor="ocr-force">{t("pdfOcr.force")}</FieldLabel>
					</Field>
				</FieldGroup>
				{task && (
					<p role="status">
						{task.state === "processing"
							? t("pdfOcr.processing", {
									current: task.current,
									total: task.total,
								})
							: task.state === "failed"
								? t("pdfOcr.failed", {
										reason: pdfToolErrorMessage(task.error, language),
									})
								: task.state === "queued"
									? t("pdfOcr.queued")
									: task.state === "completed"
										? t("pdfOcr.completed")
										: t("pdfOcr.cancelled")}
					</p>
				)}
				{(error || status.isError) && (
					<p role="alert">{error || failureMessage(status.error, language)}</p>
				)}
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						{t("common.close")}
					</Button>
					<Button
						disabled={busy || status.isPending}
						onClick={() => void submit(active)}
					>
						{t(active ? "pdfOcr.cancel" : "pdfOcr.submit")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
