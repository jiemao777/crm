"use client";

import { CustomerCellEditTrigger } from "@crm/ui/components/customer-cell-edit";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Spinner } from "@crm/ui/components/spinner";
import type { ReactNode } from "react";

export function CustomerCellSelect({
	label,
	display,
	title,
	value,
	options,
	open,
	onOpenChange,
	onValueChange,
	disabled = false,
	pending = false,
	loading = false,
	error,
}: {
	label: string;
	display: ReactNode;
	title?: string;
	value: string;
	options: { value: string; label: ReactNode }[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onValueChange: (value: string) => void;
	disabled?: boolean;
	pending?: boolean;
	loading?: boolean;
	error?: ReactNode;
}) {
	return (
		<DropdownMenu open={open} onOpenChange={onOpenChange}>
			<DropdownMenuTrigger asChild disabled={disabled || pending}>
				<CustomerCellEditTrigger
					label={label}
					title={title ?? label}
					disabled={disabled || pending}
				>
					{pending ? <Spinner /> : display}
				</CustomerCellEditTrigger>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-56">
				<DropdownMenuLabel>{label}</DropdownMenuLabel>
				{loading ? (
					<div className="flex justify-center py-3">
						<Spinner />
					</div>
				) : error ? (
					<div className="px-2 py-2 text-destructive">{error}</div>
				) : (
					<div className="max-h-64 overflow-y-auto">
						<DropdownMenuRadioGroup
							value={value}
							onValueChange={(next) => {
								if (next !== value) onValueChange(next);
							}}
						>
							{options.map((option) => (
								<DropdownMenuRadioItem key={option.value} value={option.value}>
									{option.label}
								</DropdownMenuRadioItem>
							))}
						</DropdownMenuRadioGroup>
					</div>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
