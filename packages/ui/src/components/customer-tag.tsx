import type { CSSProperties } from "react";
import {
	normalizeHexColor,
	readableTagText,
	relativeLuminance,
	tintColor,
} from "../lib/color-contrast";
import { cn } from "../lib/utils";

export function CustomerTag({
	name,
	color,
	className,
}: {
	name: string;
	color: string;
	className?: string;
}) {
	const value = normalizeHexColor(color) ?? "#0a6aff";
	const tint = relativeLuminance(value) > 0.35 ? 0.2 : 0.1;
	const background = tintColor(value, "#ffffff", tint);
	const darkBackground = tintColor(value, "#171717", tint + 0.08);
	const style = {
		"--tag-color": value,
		"--tag-background": background,
		"--tag-background-dark": darkBackground,
		"--tag-text-light": readableTagText(value, background),
		"--tag-text-dark": readableTagText(value, darkBackground),
	} as CSSProperties;
	return (
		<span
			data-slot="customer-tag"
			className={cn(
				"inline-flex h-5 min-w-0 max-w-full shrink-0 items-center rounded-[2px] border border-[var(--tag-color)] bg-[var(--tag-background)] px-[7px] text-xs leading-none dark:bg-[var(--tag-background-dark)]",
				className,
			)}
			style={style}
		>
			<span
				data-slot="customer-tag-text"
				className="truncate text-[var(--tag-text-light)] dark:text-[var(--tag-text-dark)]"
			>
				{name}
			</span>
		</span>
	);
}

export function CustomerTagList({
	tags,
	max,
}: {
	tags: { id: string; name: string; color: string }[];
	max?: number;
}) {
	const shown = max ? tags.slice(0, max) : tags;
	const hidden = max ? tags.slice(max) : [];
	return (
		<div className="flex min-w-0 max-w-full flex-wrap gap-1">
			{shown.map((tag) => (
				<CustomerTag key={tag.id} name={tag.name} color={tag.color} />
			))}
			{hidden.length ? (
				<span
					data-slot="customer-tag-more"
					className="inline-flex h-5 shrink-0 items-center rounded-[3px] border border-border px-[7px] text-xs leading-none text-muted-foreground"
					title={hidden.map((tag) => tag.name).join("、")}
				>
					+{hidden.length}
				</span>
			) : null}
		</div>
	);
}
