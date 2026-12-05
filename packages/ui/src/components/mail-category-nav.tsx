"use client";

import type { ReactNode } from "react";

export function MailCategoryNav({
	label,
	value,
	items,
	onValueChange,
	actions,
}: {
	label: string;
	value: string;
	items: { value: string; label: string; count?: number; countTitle?: string }[];
	onValueChange: (value: string) => void;
	actions?: ReactNode;
}) {
	return (
		<nav
			aria-label={label}
			className="flex shrink-0 items-center gap-4 overflow-x-auto border-b bg-background px-3"
			data-slot="mail-category-nav"
		>
			{items.map((item) => (
				<button
					key={item.value}
					type="button"
					aria-current={value === item.value ? "page" : undefined}
					title={item.countTitle}
					onClick={() => onValueChange(item.value)}
					className="relative shrink-0 border-b-2 border-transparent py-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:border-ring aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
				>
					{item.label}
					{item.count !== undefined ? (
						<span data-slot="mail-category-count"> ({item.count})</span>
					) : null}
				</button>
			))}
			{actions}
		</nav>
	);
}
