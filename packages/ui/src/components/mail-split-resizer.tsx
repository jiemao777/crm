"use client";

import type { RefObject } from "react";

export function MailSplitResizer({
	label,
	value,
	onChange,
	container,
	foldersCollapsed,
}: {
	label: string;
	value: number;
	onChange: (value: number | null) => void;
	container: RefObject<HTMLDivElement | null>;
	foldersCollapsed: boolean;
}) {
	const apply = (next: number) => onChange(Math.max(24, Math.min(45, next)));
	return (
		<div
			data-slot="mail-split-resizer"
			role="separator"
			aria-label={label}
			aria-orientation="vertical"
			aria-valuemin={24}
			aria-valuemax={45}
			aria-valuenow={Math.round(value)}
			tabIndex={0}
			onDoubleClick={() => onChange(null)}
			onPointerDown={(event) => {
				if (event.button !== 0) return;
				event.preventDefault();
				event.currentTarget.setPointerCapture(event.pointerId);
			}}
			onPointerMove={(event) => {
				if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
				const columns = container.current;
				if (!columns) return;
				const bounds = columns.getBoundingClientRect();
				const folder = columns.querySelector<HTMLElement>('[data-slot="mail-folders"]');
				const folderWidth = foldersCollapsed ? 0 : (folder?.getBoundingClientRect().width ?? 0);
				if (bounds.width <= folderWidth) return;
				apply(
					((event.clientX - bounds.left - folderWidth) /
						(bounds.width - folderWidth)) *
						100,
				);
			}}
			onPointerUp={(event) => {
				if (event.currentTarget.hasPointerCapture(event.pointerId))
					event.currentTarget.releasePointerCapture(event.pointerId);
			}}
			onKeyDown={(event) => {
				if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
					return;
				event.preventDefault();
				if (event.key === "Home") onChange(null);
				else apply(event.key === "End" ? 45 : value + (event.key === "ArrowLeft" ? -2 : 2));
			}}
		/>
	);
}
