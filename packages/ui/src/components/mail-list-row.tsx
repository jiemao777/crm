"use client";

import { Button } from "@crm/ui/components/button";
import { cn } from "@crm/ui/lib/utils";
import type { ComponentProps } from "react";

export function MailListRow({ active, unread, checked = false, ...props }: ComponentProps<"div"> & { active: boolean; unread: boolean; checked?: boolean }) {
	return <div data-slot="mail-list-row" data-unread={unread} data-active={active} data-checked={checked} className={cn("group flex min-w-0 gap-2 border-b px-3 py-3", active ? "bg-muted" : "hover:bg-muted/50")} {...props} />;
}
export function MailStarButton({ starred, ...props }: ComponentProps<typeof Button> & { starred: boolean }) {
	return <Button type="button" size="icon-xs" variant="ghost" className={cn("shrink-0 transition-opacity", !starred && "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100")} {...props} />;
}
