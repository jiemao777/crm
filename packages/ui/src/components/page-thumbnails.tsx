import type { ComponentProps, ReactNode } from "react";

export function PageEditorLayout({ children }: { children: ReactNode }) {
	return (
		<div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)_auto] sm:grid-cols-[9rem_minmax(0,1fr)_12rem] sm:grid-rows-1">
			{children}
		</div>
	);
}

export function ThumbnailNav(props: ComponentProps<"nav">) {
	return (
		<nav
			className="flex gap-2 overflow-auto bg-muted p-2 sm:flex-col"
			{...props}
		/>
	);
}

export function PageThumbnail({
	label,
	current,
	width,
	height,
	children,
	...props
}: ComponentProps<"button"> & {
	label: string;
	current: boolean;
	width: number;
	height: number;
}) {
	return (
		<button
			type="button"
			aria-label={label}
			aria-current={current ? "page" : undefined}
			className="group flex w-28 shrink-0 cursor-pointer flex-col items-center justify-center gap-2 rounded-md py-2 text-xs focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:font-semibold"
			{...props}
		>
			<span
				className="relative block box-content border border-muted-foreground bg-white shadow-sm group-aria-[current=page]:border-[3px] group-aria-[current=page]:border-primary"
				style={{ width, height }}
			>
				{children}
			</span>
			<span>{label}</span>
		</button>
	);
}
