"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Input } from "@crm/ui/components/input";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { type ReactNode, createContext, useContext, useState } from "react";
import "./customer-form.css";

export const CustomerSettingsScope = createContext<(() => void) | null>(null);

export function CustomerColumnSettings({
	columns,
	hidden,
	label,
	title,
	closeLabel,
	searchLabel,
	optionalLabel,
	selectedLabel,
	frozenLabel,
	unfrozenLabel,
	cancelLabel,
	applyLabel,
	applyToOthersLabel,
	onApply,
	onApplyToOthers,
	trigger,
}: {
	columns: {
		id: string;
		label: string;
		hideable?: boolean;
		pinned?: boolean;
	}[];
	hidden: string[];
	label: string;
	title?: string;
	closeLabel: string;
	searchLabel: string;
	optionalLabel: string;
	selectedLabel: string;
	frozenLabel: string;
	unfrozenLabel: string;
	cancelLabel: string;
	applyLabel: string;
	applyToOthersLabel?: string;
	onApply: (hidden: string[]) => void;
	onApplyToOthers?: (hidden: string[]) => void;
	trigger?: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const closeSettings = useContext(CustomerSettingsScope);
	const [draft, setDraft] = useState(hidden);
	const [search, setSearch] = useState("");
	const shown = columns.filter((column) =>
		column.label.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
	);
	const visible = columns.filter(
		(column) => column.hideable === false || !draft.includes(column.id),
	);
	const frozen = visible.filter((column) => column.pinned);
	const unfrozen = visible.filter((column) => !column.pinned);
	const changeOpen = (next: boolean) => {
		if (next) {
			closeSettings?.();
			setDraft(hidden);
			setSearch("");
		}
		setOpen(next);
	};
	const toggle = (id: string, checked: boolean) => {
		setDraft((current) =>
			checked
				? current.filter((value) => value !== id)
				: [...new Set([...current, id])],
		);
	};
	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<DialogTrigger asChild>
				{trigger ?? (
					<Button variant="outline" size="sm">
						{label}
					</Button>
				)}
			</DialogTrigger>
			<DialogContent
				data-customer-columns
				size="wide"
				surface="customer"
				closeLabel={closeLabel}
				aria-describedby={undefined}
			>
				<DialogHeader>
					<DialogTitle>{title ?? label}</DialogTitle>
				</DialogHeader>
				<div data-slot="customer-column-layout">
					<div>
						<h3>{optionalLabel}</h3>
						<Input
							aria-label={searchLabel}
							placeholder={searchLabel}
							value={search}
							onChange={(event) => setSearch(event.target.value)}
						/>
						<div data-slot="customer-column-options">
							{shown.map((column) => (
								<label key={column.id}>
									<Checkbox
										checked={
											column.hideable === false || !draft.includes(column.id)
										}
										disabled={column.hideable === false}
										onCheckedChange={(checked) =>
											toggle(column.id, checked === true)
										}
									/>
									{column.label}
								</label>
							))}
						</div>
					</div>
					<div data-slot="customer-column-selected">
						<h3>{selectedLabel}</h3>
						{frozen.length > 0 ? (
							<section data-slot="customer-column-selected-group">
								<h4>{frozenLabel}</h4>
								<ol>
									{frozen.map((column) => (
										<li key={column.id}>{column.label}</li>
									))}
								</ol>
							</section>
						) : null}
						{unfrozen.length > 0 ? (
							<section data-slot="customer-column-selected-group">
								<h4>{unfrozenLabel}</h4>
								<ol>
									{unfrozen.map((column) => (
										<li key={column.id}>{column.label}</li>
									))}
								</ol>
							</section>
						) : null}
					</div>
				</div>
				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline">{cancelLabel}</Button>
					</DialogClose>
					{applyToOthersLabel && onApplyToOthers ? (
						<Button
							variant="outline"
							onClick={() => {
								onApplyToOthers(draft);
								setOpen(false);
							}}
						>
							{applyToOthersLabel}
						</Button>
					) : null}
					<Button
						onClick={() => {
							onApply(draft);
							setOpen(false);
						}}
					>
						{applyLabel}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
