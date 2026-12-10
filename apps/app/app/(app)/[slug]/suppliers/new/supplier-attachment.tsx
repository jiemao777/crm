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
import {
	Field,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@crm/ui/components/field";
import { cn } from "@crm/ui/lib/utils";
import { FileText, Upload } from "lucide-react";
import Image from "next/image";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { attachmentFormats } from "./supplier-create-fields";

function LocalPreview({ file, pdf }: { file: File; pdf: boolean }) {
	const [url, setUrl] = useState("");
	useEffect(() => {
		const localUrl = URL.createObjectURL(
			pdf ? file.slice(0, file.size, "application/pdf") : file,
		);
		setUrl(localUrl);
		return () => URL.revokeObjectURL(localUrl);
	}, [file, pdf]);

	if (!url) return <p role="status">正在准备预览…</p>;
	if (pdf)
		return (
			<iframe
				src={url}
				title={`PDF 预览 · ${file.name}`}
				className="h-[65dvh] w-full rounded-md border"
			/>
		);
	return (
		<div className="grid place-items-center rounded-md bg-muted">
			<Image
				src={url}
				alt={file.name}
				width={800}
				height={600}
				unoptimized
				className="h-auto max-h-[65dvh] w-auto max-w-full object-contain"
			/>
		</div>
	);
}

function PreviewButton({
	file,
	pdf,
	disabled,
}: {
	file: File;
	pdf: boolean;
	disabled: boolean;
}) {
	const [open, setOpen] = useState(false);
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<Button
					type="button"
					variant="outline-primary"
					size="sm"
					disabled={disabled}
				>
					预览
				</Button>
			</DialogTrigger>
			<DialogContent size="wide" scrollable closeLabel="关闭">
				<DialogHeader>
					<DialogTitle>{file.name}</DialogTitle>
					<DialogDescription>本地附件预览</DialogDescription>
				</DialogHeader>
				{open ? <LocalPreview file={file} pdf={pdf} /> : null}
			</DialogContent>
		</Dialog>
	);
}

function fileSize(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function SupplierAttachment({
	id,
	file,
	typeLabel,
	error,
	invalidFile,
	disabled,
	onFile,
}: {
	id: string;
	file: File | null;
	typeLabel: string;
	error?: string;
	invalidFile: boolean;
	disabled: boolean;
	onFile: (file: File | null) => void;
}) {
	const input = useRef<HTMLInputElement>(null);
	const [dragOver, setDragOver] = useState(false);
	const [dropError, setDropError] = useState("");
	const message = error || dropError;
	const pdf = Boolean(file && /\.pdf$/i.test(file.name));
	const image = Boolean(file && /\.(png|jpe?g|gif|webp)$/i.test(file.name));

	function choose(next: File | null) {
		setDropError("");
		onFile(next);
	}

	function drop(event: DragEvent<HTMLFieldSetElement>) {
		event.preventDefault();
		setDragOver(false);
		if (disabled) return;
		const { files } = event.dataTransfer;
		if (files.length > 1) setDropError("每次只能选择一个文件");
		else if (files[0]) choose(files[0]);
	}

	return (
		<Field className="sm:col-span-2">
			<FieldLabel htmlFor={id}>文件</FieldLabel>
			<input
				ref={input}
				type="file"
				hidden
				accept={attachmentFormats}
				disabled={disabled}
				onChange={(event) => {
					if (event.currentTarget.files?.[0])
						choose(event.currentTarget.files[0]);
					event.currentTarget.value = "";
				}}
			/>
			<fieldset
				className={cn(
					"flex min-w-0 flex-wrap items-center gap-3 rounded-lg border p-3",
					dragOver
						? "border-primary bg-primary/10"
						: file && !invalidFile
							? "border-primary/25 bg-primary/5"
							: "border-border border-dashed bg-muted/30",
				)}
				aria-label="拖拽上传区"
				onDragOver={(event) => {
					if (!event.dataTransfer.types.includes("Files")) return;
					event.preventDefault();
					event.dataTransfer.dropEffect = disabled ? "none" : "copy";
					if (!disabled) setDragOver(true);
				}}
				onDragLeave={(event) => {
					if (
						!(event.relatedTarget instanceof Node) ||
						!event.currentTarget.contains(event.relatedTarget)
					)
						setDragOver(false);
				}}
				onDrop={drop}
			>
				<span className="grid size-9 shrink-0 place-items-center rounded-md border bg-card text-primary">
					{file ? (
						<FileText className="size-4" aria-hidden="true" />
					) : (
						<Upload className="size-4" aria-hidden="true" />
					)}
				</span>
				<div className="min-w-0 flex-1">
					<p className="wrap-anywhere font-medium text-sm">
						{file?.name ?? "拖拽文件至此，或选择文件"}
					</p>
					<FieldDescription id={`${id}-help`}>
						{file
							? `${fileSize(file.size)} · ${typeLabel} · ${invalidFile ? "文件校验未通过" : "待随档案提交"}`
							: "支持 PDF、图片、Word、Excel、CSV，最大 20 MB。"}
					</FieldDescription>
				</div>
				<div className="flex flex-wrap gap-1.5">
					{file && !invalidFile && (pdf || image) ? (
						<PreviewButton file={file} pdf={pdf} disabled={disabled} />
					) : null}
					<Button
						id={id}
						type="button"
						size="sm"
						variant="outline"
						disabled={disabled}
						aria-invalid={Boolean(message)}
						aria-describedby={message ? `${id}-help ${id}-error` : `${id}-help`}
						onClick={() => input.current?.click()}
					>
						{file ? "更换文件" : "选择文件"}
					</Button>
					{file ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={disabled}
							onClick={() => {
								choose(null);
								document.getElementById(id)?.focus();
							}}
						>
							移除
						</Button>
					) : null}
				</div>
			</fieldset>
			{message ? <FieldError id={`${id}-error`}>{message}</FieldError> : null}
		</Field>
	);
}
