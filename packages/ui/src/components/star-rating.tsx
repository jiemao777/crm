"use client";

import StarFilled from "@carbon/icons-react/es/StarFilled";
import { cn } from "@crm/ui/lib/utils";
import { Button } from "@crm/ui/components/button";
import { Icon } from "@crm/ui/components/icon";

export function StarRating({
	id,
	size = "default",
	label,
	value,
	disabled = false,
	onValueChange,
}: {
	id?: string;
	size?: "default" | "compact";
	label: string;
	value: number | null;
	disabled?: boolean;
	onValueChange: (value: number) => void;
}) {
	return (
		<div
			id={id}
			role="radiogroup"
			aria-label={label}
			className={cn(
				"flex items-center gap-1",
				size === "compact" &&
					"w-24 [&_button]:size-4 [&_button]:p-0 [&_svg]:size-4",
			)}
		>
			{[1, 2, 3, 4, 5].map((rating) => (
				<Button
					key={rating}
					variant="ghost"
					size="icon"
					role="radio"
					aria-label={`${rating} / 5`}
					aria-checked={rating === value}
					tabIndex={rating === (value ?? 1) ? 0 : -1}
					disabled={disabled}
					onClick={(event) => {
						event.stopPropagation();
						onValueChange(rating);
					}}
					onKeyDown={(event) => {
						const next =
							event.key === "Home"
								? 1
								: event.key === "End"
									? 5
									: event.key === "ArrowRight" || event.key === "ArrowDown"
										? (rating % 5) + 1
										: event.key === "ArrowLeft" || event.key === "ArrowUp"
											? ((rating + 3) % 5) + 1
											: null;
						if (next === null) return;
						event.preventDefault();
						onValueChange(next);
						const radios =
							event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
								"[role=radio]",
							);
						radios?.[next - 1]?.focus();
					}}
				>
					<Icon
						className={
							rating <= (value ?? 0) ? "text-rating" : "text-rating-empty"
						}
						icon={StarFilled}
					/>
				</Button>
			))}
		</div>
	);
}
