"use client";

import { Button } from "@crm/ui/components/button";
import { cn } from "@crm/ui/lib/utils";
import { Forward, Reply, ReplyAll } from "lucide-react";

export type MailReplyAction = "reply" | "reply-all" | "forward";

export function MailReplyActions({
	label,
	labels,
	canReply,
	canSend,
	pending = false,
	disabledReasons,
	disabledLink,
	placement = "top",
	compact = false,
	hideForward = false,
	onAction,
}: {
	label: string;
	labels: Record<MailReplyAction, string>;
	canReply: boolean;
	canSend: boolean;
	pending?: boolean;
	disabledReasons: { readOnly: string; sendingUnavailable: string };
	disabledLink?: { href: string; label: string };
	placement?: "top" | "bottom";
	compact?: boolean;
	hideForward?: boolean;
	onAction: (action: MailReplyAction) => void;
}) {
	const disabled = !canReply || !canSend || pending;
	const disabledReason = !canReply
		? disabledReasons.readOnly
		: !canSend
			? disabledReasons.sendingUnavailable
			: undefined;
	return (
		<div
			data-slot="mail-reply-actions"
			data-compact={compact || undefined}
			role="toolbar"
			aria-label={label}
			className={cn(
				"flex shrink-0 flex-wrap items-center gap-1 px-4 py-2",
				placement === "top" ? "border-b" : "border-t",
			)}
		>
			{(
				[
					{ action: "reply", icon: Reply },
					{ action: "reply-all", icon: ReplyAll },
					{ action: "forward", icon: Forward },
				] as const
			).filter(({ action }) => !hideForward || action !== "forward").map(({ action, icon: Icon }) => (
				<Button
					key={action}
					type="button"
					size={compact ? "icon-sm" : "sm"}
					variant={compact ? "ghost" : "outline"}
					disabled={disabled}
					title={disabledReason ?? labels[action]}
					aria-label={labels[action]}
					onClick={() => onAction(action)}
				>
					<Icon data-icon="inline-start" />
					{compact ? null : labels[action]}
				</Button>
			))}
			{disabledReason && !compact ? (
				disabledLink ? (
					<a
						href={disabledLink.href}
						title={disabledReason}
						className="text-xs text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
					>
						{disabledLink.label}
					</a>
				) : (
					<span className="text-xs text-muted-foreground">
						{disabledReason}
					</span>
				)
			) : null}
		</div>
	);
}
