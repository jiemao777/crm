import type { ComponentProps } from "react";
import { cn } from "@crm/ui/lib/utils";

const markedTexture =
	"bg-[repeating-linear-gradient(135deg,transparent_0_5px,#33415588_5px_7px)]";

export function PdfFieldFrame({
	box,
	marked,
	preview,
	centered,
	passive,
	objectFrame,
	children,
	...props
}: ComponentProps<"button"> & {
	box: { x: number; y: number; width: number; height: number };
	marked?: boolean;
	preview?: string;
	centered?: boolean;
	passive?: boolean;
	objectFrame?: boolean;
}) {
	const outside = objectFrame && box.height < 16;
	const lines = preview?.split("\n") ?? [];
	const columns = lines.reduce(
		(longest, line) => Math.max(longest, Array.from(line).length),
		1,
	);
	const fontSize = Math.max(
		1,
		Math.min(18, (box.height - 4) / Math.max(1, lines.length), (box.width - 4) / columns),
	);
	return (
		<button
			type="button"
			{...props}
			disabled={passive || props.disabled}
			aria-hidden={passive || undefined}
			className={cn(
				"absolute flex cursor-pointer items-start justify-start border border-dashed border-slate-800 text-left hover:outline-2 hover:outline-offset-[-2px] hover:outline-ring focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ring aria-pressed:border-2 aria-pressed:border-solid",
				preview === undefined ? !outside && "overflow-hidden" : "items-center bg-white",
				!objectFrame && "focus-visible:z-10",
				centered && "justify-center",
				passive && "pointer-events-none border-transparent",
				marked && markedTexture,
			)}
			style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
		>
			{preview !== undefined && (
				<span
					className="max-h-full max-w-full overflow-hidden whitespace-pre text-slate-950 leading-none"
					style={{ fontSize }}
				>
					{preview}
				</span>
			)}
			<span
				className={cn(
					"inline-flex items-center gap-0.5 truncate rounded-sm bg-white/95 px-1 text-[10px] font-semibold leading-tight text-slate-900",
					outside && "pointer-events-none absolute",
					outside && (box.x >= 64 ? "right-full top-0" : box.y >= 14 ? "left-0 bottom-full" : "left-0 top-full"),
					preview !== undefined && "pointer-events-none absolute left-0",
					preview !== undefined && (box.y >= 14 ? "bottom-full" : "top-full"),
					passive && "hidden",
				)}
			>
				{children}
			</span>
		</button>
	);
}

export function PdfOverlayLabel({ label }: { label: string }) {
	return (
		<span className="pointer-events-none absolute inset-x-0 top-0 h-full border border-dashed border-slate-500">
			<span className="absolute bottom-full left-0 rounded-sm bg-white/95 px-1 text-[9px] text-slate-900">
				{label}
			</span>
		</span>
	);
}

export function PdfRemovalMark({
	box,
	label,
}: {
	box: { x: number; y: number; width: number; height: number };
	label: string;
}) {
	return (
		<span
			className={cn(
				"pointer-events-none absolute overflow-hidden border border-dashed border-slate-800",
				markedTexture,
			)}
			style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
		>
			<span className="bg-white px-1 text-[10px] font-semibold text-slate-900">
				{label}
			</span>
		</span>
	);
}

export function PdfFieldSelect(props: ComponentProps<"select">) {
	return (
		<select
			className="w-full min-w-0 rounded-control border border-input bg-card px-2 py-1 text-sm focus-visible:outline-ring disabled:opacity-60"
			{...props}
		/>
	);
}

export function SignatureThumbnail({ src }: { src: string }) {
	return <img className="h-8 w-20 object-contain" src={src} alt="" />;
}
