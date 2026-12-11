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
import { FieldError } from "@crm/ui/components/field";
import { FileDropZone } from "@crm/ui/components/file-drop-zone";
import { FileText } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { LocalPdfPreview } from "./logistics-create-pdf-preview";

const accept = ".pdf,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx,.xls,.xlsx,.csv";
const maxFileSize = 20 * 1024 * 1024;
const previewImage = /\.(png|jpe?g|gif|webp)$/i;
const previewPdf = /\.pdf$/i;

function LocalImagePreview({ file }: { file: File }) {
	const [url, setUrl] = useState("");
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		const objectUrl = URL.createObjectURL(file);
		setUrl(objectUrl);
		return () => URL.revokeObjectURL(objectUrl);
	}, [file]);
	if (!url) return <p role="status">正在加载预览…</p>;
	if (failed) return <p role="alert">无法显示此图片，请检查文件格式。</p>;
	return (
		<div className="grid place-items-center rounded-md bg-muted p-2">
			<Image
				src={url}
				alt={file.name}
				width={960}
				height={720}
				unoptimized
				className="h-auto max-h-[65svh] w-auto max-w-full object-contain"
				onError={() => setFailed(true)}
			/>
		</div>
	);
}

export function LogisticsAttachment({
	id,
	file,
	error,
	rejected,
	disabled,
	onChange,
	onReject,
}: {
	id: string;
	file: File | null;
	error: string | undefined;
	rejected: string;
	disabled: boolean;
	onChange: (file: File | null) => void;
	onReject: (message: string) => void;
}) {
	function selectFiles(files: File[]) {
		const [next] = files;
		if (!next) return;
		if (files.length > 1) return onReject("一次只能添加一个资质文件。");
		const extension = next.name.match(/\.[^.]+$/)?.[0].toLowerCase();
		if (
			!extension ||
			!accept.split(",").includes(extension) ||
			!next.size ||
			next.size > maxFileSize
		)
			return onReject("请选择支持格式的非空文件，最大 20 MB。");
		onChange(next);
	}
	const message = rejected || error;
	return (
		<div
			id={id}
			tabIndex={-1}
			aria-describedby={message ? `${id}-error` : undefined}
			className="grid min-w-0 gap-2 sm:col-span-2"
		>
			{file ? (
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/25 bg-primary/5 p-3">
					<div className="flex min-w-0 flex-1 items-center gap-2">
						<span className="grid size-8 shrink-0 place-items-center rounded-md border bg-card text-primary">
							<FileText className="size-4" aria-hidden="true" />
						</span>
						<div className="min-w-0">
							<p className="wrap-anywhere font-medium text-sm">{file.name}</p>
							<p className="text-muted-foreground text-xs">
								{file.size >= 1024 * 1024
									? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
									: `${Math.max(1, Math.round(file.size / 1024))} KB`}{" "}
								· 待随档案提交
							</p>
						</div>
					</div>
					<div className="flex gap-1.5">
						{(previewImage.test(file.name) || previewPdf.test(file.name)) && (
							<Dialog>
								<DialogTrigger asChild>
									<Button
										type="button"
										variant="outline-primary"
										size="xs"
										disabled={disabled}
									>
										预览
									</Button>
								</DialogTrigger>
								<DialogContent size="wide" scrollable closeLabel="关闭">
									<DialogHeader>
										<DialogTitle>附件预览</DialogTitle>
										<DialogDescription>{file.name}</DialogDescription>
									</DialogHeader>
									{previewPdf.test(file.name) ? (
										<LocalPdfPreview file={file} />
									) : (
										<LocalImagePreview file={file} />
									)}
								</DialogContent>
							</Dialog>
						)}
						<Button
							type="button"
							size="xs"
							variant="outline"
							disabled={disabled}
							onClick={() => onChange(null)}
						>
							移除
						</Button>
					</div>
				</div>
			) : (
				<FileDropZone
					label="选择文件或拖拽到此处"
					dropLabel="松开鼠标添加文件"
					hint="支持 PDF、图片、Word、Excel、CSV，最多 1 个文件，最大 20 MB。"
					accept={accept}
					disabled={disabled}
					onFiles={selectFiles}
				/>
			)}
			{message && <FieldError id={`${id}-error`}>{message}</FieldError>}
			{rejected && (
				<Button
					type="button"
					size="xs"
					variant="outline"
					onClick={() => onReject("")}
				>
					清除附件错误
				</Button>
			)}
		</div>
	);
}
