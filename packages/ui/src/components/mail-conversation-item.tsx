"use client";

import { ChevronDown } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { PersonAvatar } from "@crm/ui/components/person-avatar";

export function MailConversationItem({
	collapsed,
	from,
	email,
	image,
	date,
	snippet,
	children,
	focus = false,
}: {
	collapsed: boolean;
	from: string;
	email: string;
	image?: string | null;
	date: string;
	snippet?: string | null;
	children: ReactNode;
	focus?: boolean;
}) {
	const [expanded, setExpanded] = useState(false);
	const reveal = useCallback((node: HTMLDivElement | null) => {
		if (focus) node?.scrollIntoView({ block: "nearest" });
	}, [focus]);
	if (!collapsed) return <div ref={reveal} data-slot="mail-current-message">{children}</div>;
	return (
		<details
			data-slot="mail-history-message"
			className="group border-b"
			onToggle={(event) => setExpanded(event.currentTarget.open)}
		>
			<summary className="flex cursor-pointer list-none items-center gap-3 py-3 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
				<PersonAvatar name={from} email={email} src={image} size="sm" />
				<div className="min-w-0 flex-1">
					<div className="flex items-center gap-2 text-xs">
						<span className="min-w-0 flex-1 truncate font-medium">{from}</span>
						<span className="shrink-0 text-muted-foreground tabular-nums">
							{date}
						</span>
					</div>
					<p className="mt-1 truncate text-xs text-muted-foreground">
						{snippet || email}
					</p>
				</div>
				<ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
			</summary>
			{expanded ? children : null}
		</details>
	);
}
