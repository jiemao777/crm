"use client";

import { Button } from "@crm/ui/components/button";
import { TabsList } from "@crm/ui/components/tabs";
import { cn } from "@crm/ui/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ComponentProps, useCallback, useRef, useState } from "react";
import "./scrollable-tabs-list.css";

export function ScrollableTabsList({
	previousLabel,
	nextLabel,
	...props
}: ComponentProps<typeof TabsList> & {
	previousLabel: string;
	nextLabel: string;
}) {
	const list = useRef<HTMLDivElement | null>(null);
	const [edges, setEdges] = useState({ previous: false, next: false });
	const update = useCallback(() => {
		const node = list.current;
		if (!node) return;
		const previous = node.scrollLeft > 1;
		const next = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
		setEdges((current) => current.previous === previous && current.next === next ? current : { previous, next });
	}, []);
	const attach = useCallback((node: HTMLDivElement | null) => {
		list.current = node;
		if (!node) return;
		const observer = new ResizeObserver(update);
		observer.observe(node);
		for (const child of node.children) observer.observe(child);
		const frame = requestAnimationFrame(() => {
			const active = node.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
			if (active) {
				const bounds = node.getBoundingClientRect();
				const selected = active.getBoundingClientRect();
				if (selected.right > bounds.right) node.scrollLeft += selected.right - bounds.right;
				if (selected.left < bounds.left) node.scrollLeft -= bounds.left - selected.left;
			}
			update();
		});
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			list.current = null;
		};
	}, [update]);
	const move = (direction: number) => {
		const node = list.current;
		if (node) node.scrollBy({ left: direction * node.clientWidth * 0.75, behavior: "auto" });
	};

	return (
		<div data-slot="scrollable-tabs-navigation">
			<Button type="button" variant="ghost" size="icon-sm" aria-label={previousLabel} disabled={!edges.previous} onClick={() => move(-1)}>
				<ChevronLeft />
			</Button>
			<TabsList {...props} ref={attach} scrollable className={cn(props.className, "group-data-horizontal/tabs:h-[46px]!")} data-scroll-controls="visible" onScroll={(event) => { props.onScroll?.(event); update(); }} />
			<Button type="button" variant="ghost" size="icon-sm" aria-label={nextLabel} disabled={!edges.next} onClick={() => move(1)}>
				<ChevronRight />
			</Button>
		</div>
	);
}
