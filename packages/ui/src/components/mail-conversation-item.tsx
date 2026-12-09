"use client";

import { ChevronDown, Paperclip } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { PersonAvatar } from "@crm/ui/components/person-avatar";

export function MailConversationItem({
	collapsed,
	from,
	email,
	image,
	date,
	snippet,
	attachments,
	children,
	focus = false,
}: {
	collapsed: boolean;
	from: string;
	email: string;
	image?: string | null;
	date: string;
	snippet?: string | null;
	attachments?: { count: number; label: string } | null;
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
						{attachments && attachments.count > 0 ? (
							<span
								data-slot="mail-history-attachments"
								className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 font-medium text-[10px] text-muted-foreground"
								aria-label={attachments.label}
								title={attachments.label}
							>
								<Paperclip className="size-3" aria-hidden="true" />
								{attachments.count}
							</span>
						) : null}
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
