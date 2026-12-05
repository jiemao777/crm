"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { ChevronDown, Link2, SlidersHorizontal, X } from "lucide-react";
import { Fragment } from "react";

export type MailFilterGroup = {
	id: string;
	label: string;
	value: string;
	options: { value: string; label: string }[];
	onValueChange: (value: string) => void;
};

export function MailFilters({
	label,
	groups,
	linkLabel,
	linkPending,
	onLink,
}: {
	label: string;
	groups: MailFilterGroup[];
	linkLabel: string;
	linkPending: boolean;
	onLink: () => void;
}) {
	const activeCount = groups.filter(
		(group) => group.value !== group.options[0]?.value,
	).length;

	return (
		<div data-slot="mail-filter-control">
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button size="sm" variant="outline">
						<SlidersHorizontal data-icon="inline-start" />
						{label}
						{activeCount > 0 ? (
							<Badge variant="secondary">{activeCount}</Badge>
						) : null}
						<ChevronDown data-icon="inline-end" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="min-w-56">
					{groups.map((group, index) => (
						<Fragment key={group.id}>
							{index > 0 ? <DropdownMenuSeparator /> : null}
							<DropdownMenuLabel>{group.label}</DropdownMenuLabel>
							<DropdownMenuRadioGroup
								aria-label={group.label}
								value={group.value}
								onValueChange={group.onValueChange}
							>
								{group.options.map((option) => (
									<DropdownMenuRadioItem
										key={option.value}
										value={option.value}
									>
										{option.label}
									</DropdownMenuRadioItem>
								))}
							</DropdownMenuRadioGroup>
						</Fragment>
					))}
					<DropdownMenuSeparator />
					<DropdownMenuGroup>
						<DropdownMenuItem disabled={linkPending} onSelect={onLink}>
							<Link2 />
							{linkLabel}
						</DropdownMenuItem>
					</DropdownMenuGroup>
				</DropdownMenuContent>
			</DropdownMenu>
			{groups
				.filter((group) => group.value !== group.options[0]?.value)
				.map((group) => (
					<Button
						key={group.id}
						size="sm"
						variant="secondary"
						onClick={() =>
							group.onValueChange(group.options[0]?.value ?? "all")
						}
						aria-label={`${group.label}: ${group.options.find((option) => option.value === group.value)?.label} → ${group.options[0]?.label}`}
					>
						{
							group.options.find((option) => option.value === group.value)
								?.label
						}
						<X data-icon="inline-end" />
					</Button>
				))}
		</div>
	);
}
