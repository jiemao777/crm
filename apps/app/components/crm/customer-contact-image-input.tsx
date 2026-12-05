"use client";

import { Avatar, AvatarImage } from "@crm/ui/components/avatar";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

export function CustomerContactImageInput({
	id,
	value,
	onChange,
	onPreparingChange,
	disabled,
}: {
	id: string;
	value?: string;
	onChange: (value: string) => void;
	onPreparingChange: (preparing: boolean) => void;
	disabled?: boolean;
}) {
	const { language } = useLanguage();
	const [error, setError] = useState(false);
	const fileInput = useRef<HTMLInputElement>(null);
	const request = useRef(0);
	async function prepare(file: File) {
		const sequence = ++request.current;
		setError(false);
		onPreparingChange(true);
		try {
			if (
				file.size > 8 * 1024 * 1024 ||
				!["image/jpeg", "image/png", "image/webp"].includes(file.type)
			)
				throw new Error("Unsupported image");
			const bitmap = await createImageBitmap(file, { resizeQuality: "high" });
			const canvas = document.createElement("canvas");
			const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height));
			canvas.width = Math.max(1, Math.round(bitmap.width * scale));
			canvas.height = Math.max(1, Math.round(bitmap.height * scale));
			const context = canvas.getContext("2d", { alpha: false });
			if (!context) {
				bitmap.close();
				throw new Error("Image unavailable");
			}
			context.fillStyle = "#fff";
			context.fillRect(0, 0, canvas.width, canvas.height);
			context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
			bitmap.close();
			let data: string | undefined;
			for (const quality of [0.8, 0.65, 0.45, 0.25]) {
				const candidate = canvas.toDataURL("image/jpeg", quality);
				if (candidate.length <= 48_000) {
					data = candidate;
					break;
				}
			}
			if (!data) throw new Error("Image size");
			if (sequence === request.current) onChange(data);
		} catch {
			if (sequence === request.current) setError(true);
		} finally {
			if (sequence === request.current) onPreparingChange(false);
		}
	}
	return (
		<>
			<Input
				ref={fileInput}
				type="file"
				hidden
				accept="image/jpeg,image/png,image/webp"
				disabled={disabled}
				onChange={(event) => {
					const input = event.currentTarget;
					const file = input.files?.[0];
					input.value = "";
					if (file) void prepare(file);
				}}
			/>
			<Button
				id={id}
				type="button"
				variant="outline"
				className="h-auto min-h-20 w-full whitespace-normal rounded-md border-dashed p-3"
				aria-describedby={`${id}-hint`}
				disabled={disabled}
				onClick={() => fileInput.current?.click()}
				onDragOver={(event) => {
					event.preventDefault();
				}}
				onDrop={(event) => {
					event.preventDefault();
					const file = event.dataTransfer.files[0];
					if (!disabled && file) void prepare(file);
				}}
				onPaste={(event) => {
					const file = event.clipboardData.files[0];
					if (!disabled && file) {
						event.preventDefault();
						void prepare(file);
					}
				}}
			>
				{localizeUiText(
					language,
					"点击选择，也可拖入或粘贴图片",
					"Choose, drop, or paste an image",
				)}
			</Button>
			<p id={`${id}-hint`} className="text-xs text-muted-foreground">
				{localizeUiText(
					language,
					"支持 1 张 JPG、PNG 或 WebP，最大 8 MB。",
					"One JPG, PNG, or WebP file up to 8 MB.",
				)}
			</p>
			{value ? (
				<div className="flex items-center gap-2">
					<Avatar className="size-12 rounded-sm after:rounded-sm">
						<AvatarImage
							src={value}
							alt=""
							className="rounded-sm object-contain"
						/>
					</Avatar>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={disabled}
						onClick={() => {
							request.current += 1;
							onPreparingChange(false);
							setError(false);
							onChange("");
						}}
					>
						{localizeUiText(language, "移除图片", "Remove image")}
					</Button>
				</div>
			) : null}
			{error ? (
				<p role="alert" className="text-sm text-destructive">
					{localizeUiText(
						language,
						"无法读取图片，请选择小于 8 MB 的 JPG、PNG 或 WebP。",
						"Use a JPG, PNG, or WebP file under 8 MB.",
					)}
				</p>
			) : null}
		</>
	);
}
