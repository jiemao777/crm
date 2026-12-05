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
import { Download } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import { MailPdfPreview } from "./mail-pdf-preview";

const previewableImage = /^image\/(png|jpeg|gif|webp|bmp|avif)$/i;

export function MailAttachmentPreview({
	filename,
	mimeType,
	url,
	className,
}: {
	filename: string;
	mimeType: string | null;
	url: string;
	className?: string;
}) {
	const { language, t } = useLanguage();
	const [imageUnavailable, setImageUnavailable] = useState(false);
	const mime = mimeType?.toLowerCase() ?? "";
	const image = previewableImage.test(mime);
	const previewUrl = `${url}?preview=1`;

	return (
		<Dialog onOpenChange={(open) => open && setImageUnavailable(false)}>
			<DialogTrigger asChild>
				<button
					type="button"
					className={cn(
						"cursor-pointer truncate text-left hover:underline focus-visible:outline-2 focus-visible:outline-ring",
						className,
					)}
					title={`${filename} (${t("mail.previewAttachment")})`}
				>
					{filename}
				</button>
			</DialogTrigger>
			<DialogContent
				data-slot="mail-attachment-preview"
				className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden shadow-lg sm:max-w-[min(60rem,calc(100%-2rem))]"
			>
				<DialogHeader className="flex-row items-center gap-3 pr-9">
					<DialogTitle className="mr-auto min-w-0 truncate" title={filename}>
						{filename}
					</DialogTitle>
					<DialogDescription className="sr-only">
						{localizeUiText(
							language,
							"邮件附件预览",
							"Email attachment preview",
						)}
					</DialogDescription>
					<Button asChild variant="outline" size="sm" className="shrink-0">
						<a href={url} download={filename}>
							<Download aria-hidden="true" />
							{t("common.download")}
						</a>
					</Button>
				</DialogHeader>
				{image && !imageUnavailable ? (
					<div className="grid min-h-32 min-w-0 place-items-center overflow-auto rounded-md bg-muted">
						<Image
							alt={filename}
							src={previewUrl}
							width={960}
							height={720}
							unoptimized
							className="h-auto max-h-[calc(100dvh-7rem)] w-auto max-w-full object-contain"
							onError={() => setImageUnavailable(true)}
						/>
					</div>
				) : mime === "application/pdf" ? (
					<MailPdfPreview url={previewUrl} filename={filename} />
				) : mime === "text/plain" ? (
					<iframe
						title={filename}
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
