import type { ComponentProps } from "react";
import { Button } from "./button";
import { cn } from "@crm/ui/lib/utils";

type ToolbarProps = {
	style: React.CSSProperties;
	family: "serif" | "sans" | "auto";
	detected: "serif" | "sans";
	bold: boolean;
	size: number;
	color: string;
	onFamily: (value: "serif" | "sans" | "auto") => void;
	onBold: () => void;
	onSize: (value: number) => void;
	onColor: (value: string) => void;
	onDone: () => void;
};
export function PdfFontToolbar(p: ToolbarProps) {
	return (
		<div
			role="toolbar"
			aria-label="文字样式"
			style={p.style}
			className="absolute z-30 flex flex-wrap items-center gap-1 rounded-md border bg-popover p-1 text-xs text-popover-foreground shadow-md"
		>
			<select
				aria-label="字体"
				className="rounded border bg-background p-1"
				value={p.family}
				onChange={(e) => p.onFamily(e.target.value as ToolbarProps["family"])}
			>
				<option value="auto">
					自动（{p.detected === "serif" ? "宋体" : "黑体"}）
				</option>
				<option value="serif">宋体</option>
				<option value="sans">黑体</option>
			</select>
			<Button
				type="button"
				size="sm"
				variant={p.bold ? "secondary" : "ghost"}
				aria-pressed={p.bold}
				onClick={p.onBold}
			>
				加粗
			</Button>
			<label>
				字号{" "}
				<input
					aria-label="字号"
					type="number"
					min="4"
					max="144"
					step="any"
					defaultValue={Number(p.size.toFixed(2))}
					onBlur={(e) => {
						e.currentTarget.value = String(Number(p.size.toFixed(2)));
					}}
					className="w-14 rounded border bg-background p-1"
					onChange={(e) => {
						const n = e.currentTarget.valueAsNumber;
						if (n >= 4 && n <= 144) p.onSize(n);
					}}
				/>
			</label>
			<label className="flex items-center gap-1">
				颜色
				<input
					aria-label="颜色"
					type="color"
					value={p.color}
					className="size-6"
					onChange={(e) => p.onColor(e.target.value)}
				/>
			</label>
			<Button type="button" size="sm" variant="ghost" onClick={p.onDone}>
				确定
			</Button>
		</div>
	);
}
export function PdfInlineBackground(props: ComponentProps<"span">) {
	return (
		<span
			{...props}
			aria-hidden="true"
			className="pointer-events-none absolute inset-0 bg-white"
		/>
	);
}
export function PdfInlineInput({
	pending,
	...props
}: ComponentProps<"textarea"> & { pending: boolean }) {
	return (
		<textarea
			{...props}
			className={cn(
				"pdf-editor-line absolute z-20 m-0 resize-none appearance-none overflow-hidden border-0 p-0 outline outline-1 outline-ring",
				pending ? "bg-white" : "bg-transparent",
			)}
		/>
	);
}
export function PdfInlineValue(props: ComponentProps<"span">) {
	return (
		<span
			{...props}
			className="pdf-editor-line absolute block whitespace-pre"
		/>
	);
}
