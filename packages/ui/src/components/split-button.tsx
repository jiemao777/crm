"use client";

import { Button } from "@crm/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type SplitButtonItem = {
	label: string;
	href: string;
	disabled?: boolean;
};

export function SplitButton({
	label,
	href,
	menuLabel,
	items,
	disabled = false,
}: {
	label: string;
	href: string;
	menuLabel: string;
	items: SplitButtonItem[];
	disabled?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	function cancelClose() {
		if (closeTimer.current) {
			clearTimeout(closeTimer.current);
			closeTimer.current = null;
		}
	}

	function scheduleClose() {
		cancelClose();
		closeTimer.current = setTimeout(() => setOpen(false), 120);
	}

	useEffect(() => () => cancelClose(), []);

	return (
		<div
			data-slot="split-button"
			className="flex items-center"
			onMouseEnter={() => {
				cancelClose();
				setOpen(true);
			}}
			onMouseLeave={scheduleClose}
		>
			<Button
				asChild
				className="h-8 rounded-l-[32px] rounded-r-none px-[19px]"
			>
				<Link href={href} aria-disabled={disabled}>
					{label}
				</Link>
			</Button>
			<DropdownMenu
				modal={false}
				open={open}
				onOpenChange={(next) => {
					cancelClose();
					setOpen(next);
				}}
			>
				<DropdownMenuTrigger asChild>
					<Button
						aria-label={menuLabel}
						disabled={disabled}
						className="h-8 w-[42px] rounded-l-none rounded-r-[32px] px-3"
					>
						<ChevronDown />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					sideOffset={4}
					className="w-[150px] min-w-[150px] rounded-control! p-0 py-2"
					onMouseEnter={cancelClose}
					onMouseLeave={scheduleClose}
				>
					{items.map((item) => (
						<DropdownMenuItem
							key={item.href}
							asChild
							disabled={item.disabled}
							className="h-9 rounded-none px-3 py-[5px] text-sm leading-[26px]"
						>
							<Link href={item.href}>{item.label}</Link>
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}
