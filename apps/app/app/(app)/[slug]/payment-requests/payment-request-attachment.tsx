import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Field, FieldDescription, FieldTitle } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { cn } from "@crm/ui/lib/utils";
import { FileText, Upload } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { paymentRequestFileSize } from "./payment-request-create-state";

function LocalPreview({ file, type }: { file: File; type: "image" | "pdf" }) {
	const [url, setUrl] = useState("");
	const [imageError, setImageError] = useState(false);

	useEffect(() => {
		const source =
			type === "pdf" ? file.slice(0, file.size, "application/pdf") : file;
		const localUrl = URL.createObjectURL(source);
		setUrl(localUrl);
		return () => URL.revokeObjectURL(localUrl);
	}, [file, type]);

	if (!url) return <p role="status">正在准备预览</p>;
	if (type === "pdf")
		return (
			<>
				<Button asChild variant="outline" size="sm">
					<a href={url} target="_blank" rel="noopener noreferrer">
						在新标签页打开 PDF
					</a>
				</Button>
				<iframe
					title={`预览 ${file.name}`}
					src={url}
					className="h-[55dvh] w-full rounded-md border"
				/>
			</>
		);
	if (imageError) return <p role="status">无法预览此图片</p>;
	return (
		<div className="relative h-[55dvh] min-w-0 rounded-md bg-muted">
			<Image
				src={url}
				alt={file.name}
				fill
				unoptimized
				className="object-contain"
				onError={() => setImageError(true)}
			/>
		</div>
	);
}

export function PaymentRequestAttachment({
	file,
	onChange,
	disabled,
}: {
	file: File | null;
	onChange: (file: File | null) => void;
	disabled: boolean;
}) {
	const id = useId();
	const input = useRef<HTMLInputElement>(null);
	const chooseButton = useRef<HTMLButtonElement>(null);
	const dragDepth = useRef(0);
	const [dragging, setDragging] = useState(false);
	const type =
		file?.type === "application/pdf" || /\.pdf$/i.test(file?.name ?? "")
			? "pdf"
			: file?.type.startsWith("image/")
				? "image"
				: null;

	return (
		<Field>
			<FieldTitle id={`${id}-title`}>付款凭证 / 发票附件（选填）</FieldTitle>
			<Input
				ref={input}
				type="file"
				hidden
				disabled={disabled}
				aria-labelledby={`${id}-title`}
				onChange={(event) => {
					const picked = event.currentTarget.files?.[0];
					if (picked) onChange(picked);
					event.currentTarget.value = "";
				}}
			/>
			<fieldset
				aria-labelledby={`${id}-title`}
				className={cn(
					"min-w-0 rounded-lg border px-4 py-3",
					file ? "border-primary/25 bg-primary/5" : "border-dashed bg-muted/30",
					dragging && !disabled && "border-primary bg-primary/10",
				)}
				onDragEnter={(event) => {
					if (!event.dataTransfer.types.includes("Files")) return;
					event.preventDefault();
					dragDepth.current += 1;
					setDragging(true);
				}}
				onDragOver={(event) => {
					if (!event.dataTransfer.types.includes("Files")) return;
					event.preventDefault();
					event.dataTransfer.dropEffect = disabled ? "none" : "copy";
				}}
				onDragLeave={() => {
					dragDepth.current = Math.max(0, dragDepth.current - 1);
					if (dragDepth.current === 0) setDragging(false);
				}}
				onDrop={(event) => {
					event.preventDefault();
					dragDepth.current = 0;
					setDragging(false);
					const dropped = event.dataTransfer.files[0];
					if (!disabled && dropped) onChange(dropped);
				}}
			>
				{file ? (
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex min-w-0 items-center gap-2">
							{type === "pdf" ? (
								<Badge variant="tag">PDF</Badge>
							) : (
								<FileText
									className="size-5 shrink-0 text-primary"
									aria-hidden
								/>
							)}
							<div className="min-w-0">
								<p className="break-all font-medium text-sm">{file.name}</p>
								<p className="text-muted-foreground text-xs" role="status">
									{dragging && !disabled
										? "松开鼠标以更换文件"
										: `${paymentRequestFileSize(file.size)} · 保存时自动上传`}
								</p>
							</div>
						</div>
						<div className="flex flex-wrap items-center">
							{type ? (
								<Dialog>
									<DialogTrigger asChild>
										<Button
											type="button"
											variant="link"
											size="sm"
											disabled={disabled}
										>
											预览
										</Button>
									</DialogTrigger>
									<DialogContent
										scrollable
										size="matching"
										closeLabel="关闭预览"
									>
										<DialogHeader>
											<DialogTitle>附件预览</DialogTitle>
											<DialogDescription className="break-all">
												{file.name}
											</DialogDescription>
										</DialogHeader>
										<LocalPreview file={file} type={type} />
									</DialogContent>
								</Dialog>
							) : null}
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={disabled}
								onClick={() => input.current?.click()}
							>
								更换
							</Button>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={disabled}
								onClick={() => {
									onChange(null);
									requestAnimationFrame(() => chooseButton.current?.focus());
								}}
							>
								移除
							</Button>
						</div>
					</div>
				) : (
					<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
						<Button
							ref={chooseButton}
							type="button"
							variant="outline"
							size="sm"
							disabled={disabled}
							aria-describedby={`${id}-help`}
							onClick={() => input.current?.click()}
						>
							<Upload data-icon="inline-start" aria-hidden />
							选择文件
						</Button>
						<FieldDescription id={`${id}-help`} role="status">
							{dragging && !disabled
								? "松开鼠标以添加附件"
								: "也可拖入 1 个文件，保存时自动上传"}
						</FieldDescription>
					</div>
				)}
			</fieldset>
		</Field>
	);
}
