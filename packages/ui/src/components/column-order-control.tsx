"use client";
import { useState } from "react";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
export function orderedColumnIds(ids: string[], order: string[]) {
	return [...new Set([...order.filter((id) => ids.includes(id)), ...ids])];
}
export function moveColumnOrder(
	ids: string[],
	order: string[],
	id: string,
	offset: number,
) {
	const next = orderedColumnIds(ids, order);
	const index = next.indexOf(id);
	const target = index + offset;
	if (index < 0 || target < 0 || target >= next.length) return next;
	next.splice(index, 1);
	next.splice(target, 0, id);
	return next;
}
export type ColumnOrderLabels = {
	trigger: string;
	title: string;
	column: string;
	earlier: string;
	later: string;
};

const ENGLISH_ORDER_LABELS: ColumnOrderLabels = {
	trigger: "Column order",
	title: "Arrange columns",
	column: "Column to move",
	earlier: "Move earlier",
	later: "Move later",
};

export function ColumnOrderControl({
	columns,
	order,
	onChange,
	onMove,
	labels = ENGLISH_ORDER_LABELS,
	disabled = false,
	surface,
}: {
	columns: { id: string; label: string }[];
	order: string[];
	onChange: (order: string[]) => void;
	onMove?: (id: string, offset: number) => void;
	labels?: ColumnOrderLabels;
	disabled?: boolean;
	surface?: "customer";
}) {
	const [selected, setSelected] = useState("");
	const ids = orderedColumnIds(
		columns.map((column) => column.id),
		order,
	);
	const chosen = ids.includes(selected) ? selected : (ids[0] ?? "");
	const index = ids.indexOf(chosen);
	const move = (offset: number) => {
		setSelected(chosen);
		if (onMove) {
			onMove(chosen, offset);
			return;
		}
		const next = [...ids];
		const target = index + offset;
		if (index < 0 || target < 0 || target >= next.length) return;
		next.splice(index, 1);
		next.splice(target, 0, chosen);
		onChange(next);
	};
	return (
		<Dialog>
			<DialogTrigger asChild>
				<Button disabled={disabled} variant="outline" size="sm">
					{labels.trigger}
				</Button>
			</DialogTrigger>
			<DialogContent surface={surface} data-customer-order={surface === "customer" || undefined}>
				<DialogHeader>
					<DialogTitle>{labels.title}</DialogTitle>
				</DialogHeader>
				<Select value={chosen} onValueChange={setSelected}>
					<SelectTrigger aria-label={labels.column}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{ids.map((id, position) => (
							<SelectItem key={id} value={id}>
								{position + 1}.{" "}
								{columns.find((column) => column.id === id)?.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Button disabled={disabled || index <= 0} onClick={() => move(-1)}>
					{labels.earlier}
				</Button>
				<Button
					disabled={disabled || index < 0 || index >= ids.length - 1}
					onClick={() => move(1)}
				>
					{labels.later}
				</Button>
			</DialogContent>
		</Dialog>
	);
}
