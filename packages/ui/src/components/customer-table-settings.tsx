"use client";

import { Button } from "@crm/ui/components/button";
import { CustomerColumnSettings } from "@crm/ui/components/customer-column-settings";
import type { ReactNode } from "react";
import "./customer-form.css";

export type CustomerTableDisplay = {
	rowHeight: "compact" | "loose";
	columnWidth: "compact" | "loose";
	striped: boolean;
	bordered: boolean;
	onChange?: (patch: Partial<CustomerTableDisplay>) => void;
};

type Labels = {
	fields: string;
	set: string;
	rowHeight: string;
	compact: string;
	loose: string;
	columnWidth: string;
	striped: string;
	bordered: string;
	columnSearch: string;
	columnTitle: string;
	optionalColumns: string;
	selectedColumns: string;
	frozenColumns: string;
	unfrozenColumns: string;
	cancel: string;
	confirm: string;
	applyToOthers?: string;
	close: string;
};

export function CustomerTableSettings({
	columns,
	hidden,
	links,
	labels,
	display,
	onDisplayChange,
	onApplyHidden,
	onApplyHiddenToOthers,
	children,
}: {
	columns: {
		id: string;
		label: string;
		hideable?: boolean;
		pinned?: boolean;
	}[];
	hidden: string[];
	links?: { label: string; href: string }[];
	labels: Labels;
	display: CustomerTableDisplay;
	onDisplayChange?: (patch: Partial<CustomerTableDisplay>) => void;
	onApplyHidden: (hidden: string[]) => void;
	onApplyHiddenToOthers?: (hidden: string[]) => void;
	children?: ReactNode;
}) {
	const segment = (
		value: "compact" | "loose",
		current: "compact" | "loose",
		onSelect: (value: "compact" | "loose") => void,
	) => (
		<Button
			type="button"
			size="sm"
			variant="outline"
			className="h-6 min-w-8 px-2 text-xs"
			data-slot="customer-settings-choice"
			data-active={value === current ? true : undefined}
			aria-pressed={value === current}
			onClick={() => onSelect(value)}
		>
			{value === "compact" ? labels.compact : labels.loose}
		</Button>
	);

	return (
		<div data-slot="customer-table-settings">
			{columns.length > 0 ? (
				<div data-slot="customer-settings-row">
					<span>{labels.fields}</span>
					<CustomerColumnSettings
						columns={columns}
						hidden={hidden}
						label={labels.fields}
						title={labels.columnTitle}
						closeLabel={labels.close}
						searchLabel={labels.columnSearch}
						optionalLabel={labels.optionalColumns}
						selectedLabel={labels.selectedColumns}
						frozenLabel={labels.frozenColumns}
						unfrozenLabel={labels.unfrozenColumns}
						cancelLabel={labels.cancel}
						applyLabel={labels.confirm}
						applyToOthersLabel={labels.applyToOthers}
						onApply={onApplyHidden}
						onApplyToOthers={onApplyHiddenToOthers}
						trigger={
							<Button type="button" variant="link" size="sm">
								{labels.set}
							</Button>
						}
					/>
				</div>
			) : null}
			{links?.map((link) => (
				<div data-slot="customer-settings-row" key={link.href}>
					<span>{link.label}</span>
					<Button asChild type="button" variant="link" size="sm">
						<a href={link.href}>{labels.set}</a>
					</Button>
				</div>
			))}
			<div data-slot="customer-settings-row">
				<span>{labels.rowHeight}</span>
				<div data-slot="customer-settings-segment" role="group" aria-label={labels.rowHeight}>
					{segment("compact", display.rowHeight, (value) =>
						onDisplayChange?.({ rowHeight: value }),
					)}
					{segment("loose", display.rowHeight, (value) =>
						onDisplayChange?.({ rowHeight: value }),
					)}
				</div>
			</div>
			<div data-slot="customer-settings-row">
				<span>{labels.columnWidth}</span>
				<div data-slot="customer-settings-segment" role="group" aria-label={labels.columnWidth}>
					{segment("compact", display.columnWidth, (value) =>
						onDisplayChange?.({ columnWidth: value }),
					)}
					{segment("loose", display.columnWidth, (value) =>
						onDisplayChange?.({ columnWidth: value }),
					)}
				</div>
			</div>
			<div data-slot="customer-settings-row">
				<span>{labels.striped}</span>
				<Button
					type="button"
					size="sm"
					variant="outline"
					role="switch"
					aria-checked={display.striped}
					data-slot="customer-settings-switch"
					data-active={display.striped ? true : undefined}
					onClick={() => onDisplayChange?.({ striped: !display.striped })}
				>
					<span aria-hidden="true" />
				</Button>
			</div>
			<div data-slot="customer-settings-row">
				<span>{labels.bordered}</span>
				<Button
					type="button"
					size="sm"
					variant="outline"
					role="switch"
					aria-checked={display.bordered}
					data-slot="customer-settings-switch"
					data-active={display.bordered ? true : undefined}
					onClick={() => onDisplayChange?.({ bordered: !display.bordered })}
				>
					<span aria-hidden="true" />
				</Button>
			</div>
			{children ? <div data-slot="customer-settings-extra">{children}</div> : null}
		</div>
	);
}
