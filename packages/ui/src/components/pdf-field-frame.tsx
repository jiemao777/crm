import type { ComponentProps } from "react";
import { Check } from "lucide-react";
import { cn } from "@crm/ui/lib/utils";

const markedTexture =
	"bg-[repeating-linear-gradient(135deg,transparent_0_5px,#33415588_5px_7px)]";

const cornerPositions = [
	"top-0 left-0",
	"top-0 right-0",
	"bottom-0 left-0",
	"bottom-0 right-0",
] as const;

export function PdfFieldFrame({
	box,
	marked,
	preview,
	centered,
	passive,
	objectFrame,
	resizeHandle,
	children,
	...props
}: ComponentProps<"button"> & {
	box: { x: number; y: number; width: number; height: number };
	marked?: boolean;
	preview?: string;
	centered?: boolean;
	passive?: boolean;
	objectFrame?: boolean;
	resizeHandle?: boolean;
}) {
	const selected =
		props["aria-pressed"] === true || props["aria-pressed"] === "true";
	const compact = Math.min(box.width, box.height) < 12;
	const showBadge = objectFrame && selected && box.width >= 16 && box.height >= 12;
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
				"absolute flex text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
				objectFrame
					? "cursor-pointer overflow-hidden border border-dashed border-slate-500/80 hover:border-solid hover:border-ring hover:bg-ring/10 aria-pressed:border-2 aria-pressed:border-solid aria-pressed:border-ring aria-pressed:bg-ring/10"
					: resizeHandle
						? "z-10 cursor-nwse-resize items-center justify-center border border-ring bg-background text-[10px] leading-none font-semibold text-foreground shadow-xs hover:bg-accent"
						: "cursor-pointer items-start justify-start border border-dashed border-slate-800 hover:outline-2 hover:outline-offset-[-2px] hover:outline-ring focus-visible:z-10 focus-visible:outline-offset-[-3px] aria-pressed:border-2 aria-pressed:border-solid",
				!objectFrame &&
					!resizeHandle &&
					(preview === undefined ? "overflow-hidden" : "items-center bg-white"),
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
			{objectFrame ? (
				selected && (
					<>
						{cornerPositions.map((position) => (
							<span
								key={position}
								aria-hidden="true"
								data-selected-handle="true"
								className={cn(
									"pointer-events-none absolute border border-ring bg-background",
									compact ? "size-1" : "size-1.5",
									position,
								)}
							/>
						))}
						{showBadge && (
							<span
								aria-hidden="true"
								data-selected-badge="true"
								className="pointer-events-none absolute top-0 right-0 flex size-3.5 items-center justify-center bg-ring text-primary-foreground"
							>
								<Check size={9} strokeWidth={3} />
							</span>
						)}
					</>
				)
			) : resizeHandle ? (
				<span aria-hidden="true">{children}</span>
			) : (
				<span
					className={cn(
						"inline-flex items-center gap-0.5 truncate rounded-sm bg-white/95 px-1 text-[10px] font-semibold leading-tight text-slate-900",
						preview !== undefined && "pointer-events-none absolute left-0",
						preview !== undefined && (box.y >= 14 ? "bottom-full" : "top-full"),
						passive && "hidden",
					)}
				>
					{children}
				</span>
			)}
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
