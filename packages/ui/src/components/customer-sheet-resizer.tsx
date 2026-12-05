"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	clampCustomerSheetWidth,
	customerSheetWidthFromPointer,
	customerSheetWidthLimits,
	parseStoredCustomerSheetWidth,
} from "@crm/ui/lib/customer-sheet-width";
import { cn } from "@crm/ui/lib/utils";

const STORAGE_KEY = "crm:customer-sheet-width";
const MOBILE_MAX = 639;
const KEYBOARD_STEP = 16;

function sheetContent(element: HTMLElement | null): HTMLElement | null {
	return element?.closest('[data-slot="sheet-content"]') ?? null;
}

export function CustomerSheetResizer({
	label = "拖动调整宽度",
	className,
}: {
	label?: string;
	className?: string;
}) {
	const handle = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState<number | null>(null);

	useEffect(() => {
		setWidth(parseStoredCustomerSheetWidth(window.localStorage.getItem(STORAGE_KEY)));
	}, []);

	useEffect(() => {
		const content = sheetContent(handle.current);
		if (!content) return;
		const mobile = window.matchMedia(`(max-width: ${MOBILE_MAX}px)`).matches;
		if (width === null || mobile) {
			content.style.width = "";
			content.style.maxWidth = "";
			return;
		}
		const applied = clampCustomerSheetWidth(width, window.innerWidth);
		content.style.width = `${applied}px`;
		content.style.maxWidth = `${applied}px`;
		return () => {
			content.style.width = "";
			content.style.maxWidth = "";
		};
	}, [width]);

	const apply = useCallback((next: number) => {
		const clamped = clampCustomerSheetWidth(next, window.innerWidth);
		setWidth(clamped);
		window.localStorage.setItem(STORAGE_KEY, String(clamped));
	}, []);

	useEffect(() => {
		const onResize = () => {
			const content = sheetContent(handle.current);
			if (!content || width === null) return;
			if (window.matchMedia(`(max-width: ${MOBILE_MAX}px)`).matches) {
				content.style.width = "";
				content.style.maxWidth = "";
				return;
			}
			const next = clampCustomerSheetWidth(width, window.innerWidth);
			content.style.width = `${next}px`;
			content.style.maxWidth = `${next}px`;
		};
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, [width]);

	const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
		const content = sheetContent(handle.current);
		if (!content) return;
		event.preventDefault();
		const startX = event.clientX;
		const startWidth = content.getBoundingClientRect().width;
		const move = (moveEvent: PointerEvent) => {
			const next = customerSheetWidthFromPointer(
				startWidth,
				startX,
				moveEvent.clientX,
				window.innerWidth,
			);
			content.style.width = `${next}px`;
			content.style.maxWidth = `${next}px`;
		};
		const stop = (upEvent: PointerEvent) => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
			document.body.style.cursor = "";
			document.body.style.userSelect = "";
			apply(
				customerSheetWidthFromPointer(
					startWidth,
					startX,
					upEvent.clientX,
					window.innerWidth,
				),
			);
		};
		document.body.style.cursor = "col-resize";
		document.body.style.userSelect = "none";
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	};

	return (
		<div
			ref={handle}
			role="separator"
			aria-orientation="vertical"
			aria-label={label}
			tabIndex={0}
			data-slot="customer-sheet-resizer"
			className={cn(
				"absolute inset-y-0 left-0 hidden w-1.5 cursor-col-resize touch-none sm:block",
				"after:absolute after:inset-y-0 after:left-0 after:w-px after:bg-transparent hover:after:bg-border focus-visible:after:bg-primary",
				className,
			)}
			onPointerDown={onPointerDown}
			onKeyDown={(event) => {
				const current = width ?? customerSheetWidthLimits.defaultWidth;
				if (event.key === "ArrowLeft") {
					event.preventDefault();
					apply(current + KEYBOARD_STEP);
				}
				if (event.key === "ArrowRight") {
					event.preventDefault();
					apply(current - KEYBOARD_STEP);
				}
				if (event.key === "Home") {
					event.preventDefault();
					apply(customerSheetWidthLimits.defaultWidth);
				}
			}}
		/>
	);
}
