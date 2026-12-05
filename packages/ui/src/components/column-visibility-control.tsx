"use client";
import { Button } from "@crm/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuTrigger,
	DropdownMenuContent,
	DropdownMenuCheckboxItem,
} from "@crm/ui/components/dropdown-menu";
export function ColumnVisibilityControl({
	columns,
	hidden,
	onChange,
	onToggle,
	label = "Columns",
	disabled = false,
}: {
	columns: { id: string; label: string; hideable?: boolean }[];
	hidden: string[];
	onChange: (hidden: string[]) => void;
	onToggle?: (id: string, visible: boolean) => void;
	label?: string;
	disabled?: boolean;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button disabled={disabled} variant="outline" size="sm">
					{label}
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent>
				{columns
					.filter((column) => column.hideable !== false)
					.map((column) => (
						<DropdownMenuCheckboxItem
							key={column.id}
							checked={!hidden.includes(column.id)}
							onCheckedChange={(checked) => {
								if (onToggle) {
									onToggle(column.id, checked === true);
									return;
								}
								onChange(
									checked
										? hidden.filter((id) => id !== column.id)
										: [...new Set([...hidden, column.id])],
								);
							}}
						>
							{column.label}
						</DropdownMenuCheckboxItem>
					))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
