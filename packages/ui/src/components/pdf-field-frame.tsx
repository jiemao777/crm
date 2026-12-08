import type { ComponentProps } from "react";
import { cn } from "@crm/ui/lib/utils";

const markedTexture =
	"bg-[repeating-linear-gradient(135deg,transparent_0_5px,#33415588_5px_7px)]";

export function PdfFieldFrame({
	box,
	marked,
	children,
	...props
}: ComponentProps<"button"> & {
	box: { x: number; y: number; width: number; height: number };
	marked?: boolean;
}) {
	return (
		<button
			type="button"
			{...props}
			className={cn(
				"absolute flex cursor-pointer items-start justify-start overflow-hidden border border-dashed border-slate-800 text-left focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ring aria-pressed:border-2 aria-pressed:border-solid",
				marked && markedTexture,
			)}
			style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
		>
			<span className="truncate rounded-sm bg-white/95 px-1 text-[10px] font-semibold leading-tight text-slate-900">
				{children}
			</span>
		</button>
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
