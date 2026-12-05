import { normalizeHexColor, stageTextColor } from "../lib/color-contrast";
import { cn } from "../lib/utils";

export function CustomerStageBadge({
	name,
	color,
	className,
}: {
	name?: string | null;
	color?: string | null;
	className?: string;
}) {
	const label = name?.trim();
	if (!label)
		return (
			<span
				data-slot="customer-stage-badge"
				className={cn(
					"inline-flex h-5 shrink-0 items-center rounded-[3px] px-[7px] text-xs leading-none",
					className,
				)}
				style={{
					backgroundColor: "var(--stage-empty)",
					color: "var(--stage-empty-foreground)",
				}}
			>
				无
			</span>
		);
	const background = normalizeHexColor(color) ?? "#7b8291";
	return (
		<span
			data-slot="customer-stage-badge"
			className={cn(
				"inline-flex h-5 min-w-0 max-w-full shrink-0 items-center rounded-[3px] px-[7px] text-xs leading-none",
				className,
			)}
			style={{ backgroundColor: background, color: stageTextColor(background) }}
		>
			<span className="truncate">{label}</span>
		</span>
	);
}
