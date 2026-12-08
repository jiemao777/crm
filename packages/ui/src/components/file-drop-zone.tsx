"use client";

import { Upload } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";

export function FileDropZone({
	label,
	dropLabel,
	hint,
	accept,
	disabled,
	onFiles,
}: {
	label: string;
	dropLabel: string;
	hint: string;
	accept: string;
	disabled: boolean;
	onFiles: (files: File[]) => void;
}) {
	const input = useRef<HTMLInputElement>(null);
	const hintId = useId();
	const [dragging, setDragging] = useState(false);
	return (
		<>
			<input
				ref={input}
				type="file"
				accept={accept}
				multiple
				hidden
				disabled={disabled}
				onChange={(event) => {
					const files = Array.from(event.currentTarget.files ?? []);
					event.currentTarget.value = "";
					onFiles(files);
				}}
			/>
			<button
				type="button"
				aria-disabled={disabled}
				aria-label={label}
				aria-describedby={hintId}
				data-dragging={dragging && !disabled}
				className="flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-muted-foreground/60 bg-muted/30 px-4 py-6 text-center text-sm hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:cursor-wait aria-disabled:opacity-60 data-[dragging=true]:border-solid data-[dragging=true]:border-primary data-[dragging=true]:bg-primary/10 [&>*]:pointer-events-none"
				onClick={() => {
					if (!disabled) input.current?.click();
				}}
				onDragOver={(event) => {
					event.preventDefault();
					const allowed =
						!disabled && event.dataTransfer.types.includes("Files");
					event.dataTransfer.dropEffect = allowed ? "copy" : "none";
					setDragging(allowed);
				}}
				onDragLeave={() => setDragging(false)}
				onDrop={(event) => {
					event.preventDefault();
					setDragging(false);
					if (!disabled) onFiles(Array.from(event.dataTransfer.files));
				}}
			>
				<Upload aria-hidden="true" className="size-7 text-primary" />
				<span className="font-medium">
					{dragging && !disabled ? dropLabel : label}
				</span>
				<span id={hintId} className="text-xs text-muted-foreground">
					{hint}
				</span>
			</button>
		</>
	);
}

export function FileUploadResults({ children }: { children: ReactNode }) {
	return (
		<ul aria-live="polite" className="divide-y text-sm empty:hidden">
			{children}
		</ul>
	);
}

export function FileUploadResult({
	name,
	status,
}: {
	name: string;
	status: string;
}) {
	return (
		<li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
			<span className="min-w-0 wrap-anywhere font-medium">{name}</span>
			<span>{status}</span>
		</li>
	);
}
