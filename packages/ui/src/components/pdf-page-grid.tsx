import type { ComponentProps, ReactNode } from "react";
import { Check } from "lucide-react";

export function RedactionMark({
	color,
	label,
}: {
	color: string;
	label: string;
}) {
	return (
		<span
			className="flex size-full items-center justify-center overflow-hidden border border-dashed border-black bg-[repeating-linear-gradient(135deg,transparent_0_4px,#33415566_4px_6px)]"
			style={{ backgroundColor: color }}
		>
			<span className="truncate rounded-sm bg-black px-1 text-[9px] leading-tight font-bold text-white">
				{label}
			</span>
		</span>
	);
}

export function RedactionSurface(props: ComponentProps<"div">) {
	return (
		<div
			className="absolute inset-0 cursor-crosshair touch-none select-none"
			{...props}
		/>
	);
}

export function RedactionOutline({
	x,
	y,
	width,
	height,
}: {
	x: number;
	y: number;
	width: number;
	height: number;
}) {
	return (
		<span
			aria-hidden="true"
			className="pointer-events-none absolute border-2 border-dashed border-black bg-white/60"
			style={{ left: x, top: y, width, height }}
		/>
	);
}

export function PdfPlanLayout({ children }: { children: ReactNode }) {
	return (
		<div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
			{children}
		</div>
	);
}

export function PdfPlanToolbar(props: ComponentProps<"div">) {
	return <div className="flex flex-wrap items-center gap-2" {...props} />;
}

export function PdfPageGrid(props: ComponentProps<"div">) {
	return (
		<div
			className="grid max-h-[68dvh] grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-3 overflow-y-auto p-1"
			{...props}
		/>
	);
}

export function PdfPlanTile({
	label,
	source,
	selectedLabel,
	children,
	...props
}: ComponentProps<"button"> & {
	label: string;
	source: string;
	selectedLabel?: string;
}) {
	return (
		<button
			type="button"
			className="grid min-w-0 gap-1 rounded-lg border bg-card p-2 text-left text-card-foreground shadow-xs outline-offset-2 hover:border-foreground focus-visible:outline-2 aria-pressed:border-ring"
			{...props}
		>
			<span className="flex h-44 items-center justify-center overflow-hidden rounded bg-muted">
				{children}
			</span>
			<span className="flex items-center justify-between gap-1 text-sm font-semibold">
				{label}
				{selectedLabel && (
					<span className="inline-flex items-center gap-1 text-xs">
						<Check size={14} />
						{selectedLabel}
					</span>
				)}
			</span>
			<span className="truncate text-xs text-muted-foreground" title={source}>
				{source}
			</span>
		</button>
	);
}

type PreviewProps = {
	width: number;
	height: number;
	scale: number;
	children: ReactNode;
	watermark?: {
		text: string;
		color: string;
		opacity: number;
		angle: number;
		fontSize: number;
	};
	number?: {
		text: string;
		position: "bottom-center" | "bottom-right" | "top-right";
		fontSize: number;
	};
};

export function PdfPlanPaper({
	width,
	height,
	scale,
	children,
	watermark,
	number,
}: PreviewProps) {
	return (
		<span
			className="relative block overflow-hidden bg-white text-black shadow-sm"
			style={{ width: width * scale, height: height * scale }}
		>
			{children}
			{(watermark || number) && (
				<svg
					aria-hidden="true"
					className="pointer-events-none absolute inset-0 size-full"
					viewBox={`0 0 ${width} ${height}`}
				>
					{watermark && (
						<text
							x={width / 2}
							y={height / 2}
							dominantBaseline="central"
							textAnchor="middle"
							fill={watermark.color}
							opacity={watermark.opacity}
							fontSize={watermark.fontSize}
							transform={`rotate(${-watermark.angle} ${width / 2} ${height / 2})`}
						>
							{watermark.text}
						</text>
					)}
					{number && (
						<text
							x={number.position === "bottom-center" ? width / 2 : width - 18}
							y={
								number.position === "top-right"
									? 18 + number.fontSize
									: height - 18
							}
							textAnchor={
								number.position === "bottom-center" ? "middle" : "end"
							}
							fontSize={number.fontSize}
						>
							{number.text}
						</text>
					)}
				</svg>
			)}
		</span>
	);
}
