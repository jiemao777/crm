"use client";

import Favorite from "@carbon/icons-react/es/Favorite";
import FavoriteFilled from "@carbon/icons-react/es/FavoriteFilled";
import type { ComponentProps } from "react";
import { cn } from "@crm/ui/lib/utils";

export function CustomerFollowToggle({
	followed,
	persistent = false,
	...props
}: ComponentProps<"button"> & { followed: boolean; persistent?: boolean }) {
	return (
		<button
			{...props}
			type="button"
			aria-pressed={followed}
			className={cn(
				"flex size-6 items-center justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [&_svg]:size-4",
				followed
					? "text-follow"
					: persistent
						? "text-muted-foreground hover:text-follow"
						: "text-muted-foreground opacity-0 hover:text-follow focus-visible:opacity-100 group-hover/customer-row:opacity-100 group-focus-within/customer-row:opacity-100",
			)}
		>
			{followed ? <FavoriteFilled /> : <Favorite />}
		</button>
	);
}
