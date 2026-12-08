"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { cn } from "@crm/ui/lib/utils";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import Image from "next/image";
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import type { PdfToolAttachmentKind } from "@crm/db/pdf-tools-contracts";
import { SendToPdfTools } from "./pdf-editor/send-to-pdf-tools";
import { PdfPreview } from "./pdf-preview";

export type AttachmentPreviewItem = {
	pdfSource?: { kind: PdfToolAttachmentKind; documentId: string };
	filename: string;
	label?: string;
	mimeType: string | null;
	url: string;
};

export function AttachmentPreview({
	filename,
	label = filename,
	mimeType,
	url,
	items,
	initialIndex = 0,
	onPreviewClose,
	downloadAction,
	triggerContent,
	className,
}: {
	filename: string;
	label?: string;
	mimeType: string | null;
	url: string;
	items?: readonly AttachmentPreviewItem[];
	initialIndex?: number;
	onPreviewClose?: () => void;
	downloadAction?: ReactNode;
	triggerContent?: ReactNode;
	className?: string;
}) {
	const { language, t } = useLanguage();
	const list: readonly AttachmentPreviewItem[] =
		items && items.length > 0 ? items : [{ filename, label, mimeType, url }];
	const clampedInitial = Math.min(Math.max(0, initialIndex), list.length - 1);
	const [activeIndex, setActiveIndex] = useState(clampedInitial);
	const [imageUnavailable, setImageUnavailable] = useState(false);

	const current = list[activeIndex] ??
		list[0] ?? { filename, label, mimeType, url };
	const mime = current.mimeType?.toLowerCase() ?? "";
	const image = mime.startsWith("image/");
	const previewUrl = `${current.url}?preview=1`;
	const hasNavigation = list.length > 1;
	const hasPrev = activeIndex > 0;
	const hasNext = activeIndex < list.length - 1;

	function selectIndex(nextIndex: number) {
		setActiveIndex(nextIndex);
		setImageUnavailable(false);
	}

	function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		if (!hasNavigation) return;
		const target = event.target as HTMLElement | null;
		if (
			target &&
			(target.tagName === "INPUT" ||
				target.tagName === "TEXTAREA" ||
				target.tagName === "SELECT" ||
				target.isContentEditable)
		) {
			return;
		}
		if (event.key === "ArrowLeft" && hasPrev) {
			event.preventDefault();
			selectIndex(activeIndex - 1);
		} else if (event.key === "ArrowRight" && hasNext) {
			event.preventDefault();
			selectIndex(activeIndex + 1);
		}
	}

	return (
		<Dialog
			onOpenChange={(open) => {
				if (open) {
					setActiveIndex(clampedInitial);
					setImageUnavailable(false);
				} else onPreviewClose?.();
			}}
		>
			<DialogTrigger asChild>
				<button
					type="button"
					className={cn(
						"cursor-pointer truncate text-left hover:underline focus-visible:outline-2 focus-visible:outline-ring",
						className,
					)}
					title={`${filename} (${t("mail.previewAttachment")})`}
				>
					{triggerContent ?? label}
				</button>
			</DialogTrigger>
			<DialogContent
				data-slot="attachment-preview"
				className={cn(
					"max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-visible shadow-lg",
					hasNavigation
						? "sm:max-w-[min(60rem,calc(100%-9rem))]"
						: "sm:max-w-[min(60rem,calc(100%-2rem))]",
				)}
				onKeyDown={handleKeyDown}
			>
				{hasNavigation ? (
					<>
						<Button
							type="button"
							variant="outline"
							size="icon"
							disabled={!hasPrev}
							onClick={() => selectIndex(activeIndex - 1)}
							aria-label={localizeUiText(language, "上一份", "Previous")}
							title={localizeUiText(language, "上一份 (←)", "Previous (←)")}
							className="absolute top-1/2 left-2 z-10 size-10 -translate-y-1/2 rounded-full bg-popover/90 shadow-md backdrop-blur-xs sm:-left-14"
						>
							<ChevronLeft className="size-5" aria-hidden="true" />
						</Button>
						<Button
							type="button"
							variant="outline"
							size="icon"
							disabled={!hasNext}
							onClick={() => selectIndex(activeIndex + 1)}
							aria-label={localizeUiText(language, "下一份", "Next")}
							title={localizeUiText(language, "下一份 (→)", "Next (→)")}
							className="absolute top-1/2 right-2 z-10 size-10 -translate-y-1/2 rounded-full bg-popover/90 shadow-md backdrop-blur-xs sm:-right-14"
						>
							<ChevronRight className="size-5" aria-hidden="true" />
						</Button>
					</>
				) : null}
				<DialogHeader className="flex-row items-center gap-3 pr-9">
					<DialogTitle
						className="mr-auto min-w-0 truncate"
						title={current.filename}
					>
						{current.filename}
					</DialogTitle>
					<DialogDescription className="sr-only">
						{localizeUiText(language, "附件预览", "Attachment preview")}
					</DialogDescription>
					{hasNavigation ? (
						<span
							className="shrink-0 text-xs tabular-nums text-muted-foreground"
							aria-live="polite"
						>
							{activeIndex + 1} / {list.length}
						</span>
					) : null}
					{current.pdfSource &&
						(mime === "application/pdf" ||
							/\.pdf$/i.test(current.filename)) && (
							<SendToPdfTools
								key={current.pdfSource.documentId}
								{...current.pdfSource}
							/>
						)}
					{downloadAction ?? (
						<Button asChild variant="outline" size="sm" className="shrink-0">
							<a href={current.url} download={current.filename}>
								<Download aria-hidden="true" />
								{t("common.download")}
							</a>
						</Button>
					)}
				</DialogHeader>
				{image && !imageUnavailable ? (
					<div className="grid min-h-32 min-w-0 place-items-center overflow-auto rounded-md bg-muted">
						<Image
							key={current.url}
							alt={current.filename}
							src={previewUrl}
							width={960}
							height={720}
							unoptimized
							className="h-auto max-h-[calc(100dvh-7rem)] w-auto max-w-full object-contain"
							onError={() => setImageUnavailable(true)}
						/>
					</div>
				) : mime === "application/pdf" ? (
					<PdfPreview
						key={current.url}
						url={previewUrl}
						filename={current.filename}
					/>
				) : mime === "text/plain" ? (
					<iframe
						key={current.url}
						title={current.filename}
						src={previewUrl}
						sandbox=""
						className="h-[min(70dvh,42rem)] w-full rounded-md border bg-white"
					/>
				) : (
					<p
						className="p-6 text-center text-sm text-muted-foreground"
						role="status"
					>
						{imageUnavailable
							? localizeUiText(
									language,
									"图片预览加载失败，可尝试下载。",
									"Unable to load the image preview. Try downloading it.",
								)
							: localizeUiText(
									language,
									"此文件格式暂不支持在线预览，请下载后打开。",
									"Preview is unavailable for this file type. Download it to open it.",
								)}
					</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
