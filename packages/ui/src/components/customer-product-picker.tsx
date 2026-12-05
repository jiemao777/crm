"use client";

import {
	createCustomerProductCatalog,
	type CustomerProductCategory,
} from "@crm/db/customer-product-catalog";
import { ChevronDown, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { Badge } from "./badge";
import {
	CustomerProductCascaderMenus,
	CustomerProductSearchResults,
} from "./customer-product-cascader-menus";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
} from "./input-group";
import { Popover, PopoverAnchor, PopoverContent } from "./popover";

export function CustomerProductPicker({
	id,
	options,
	values,
	onChange,
	disabled = false,
	labels,
}: {
	id?: string;
	options: readonly CustomerProductCategory[];
	values: readonly string[];
	onChange: (values: string[]) => void;
	disabled?: boolean;
	labels: {
		placeholder: string;
		search: string;
		menu: string;
		empty: string;
		clear: string;
		expand: (label: string) => string;
		remove: (label: string) => string;
	};
}) {
	const catalog = useMemo(
		() => createCustomerProductCatalog(options),
		[options],
	);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [path, setPath] = useState<string[]>([]);
	const [checkedValues, setCheckedValues] = useState<string[]>([]);
	const anchor = useRef<HTMLDivElement>(null);
	const menuId = useId();
	const selection = catalog.resolveSelection(values);
	const state = catalog.selectionState(open ? checkedValues : values);
	const changeOpen = (next: boolean) => {
		if (disabled) return;
		if (next && !open) {
			setCheckedValues(catalog.selectionState(values).checkedValues);
			setQuery("");
			setPath([]);
		}
		setOpen(next);
	};
	const change = (value: string, checked: boolean) => {
		if (disabled) return;
		const next = catalog.changeSelection(
			open ? checkedValues : values,
			value,
			checked,
		);
		setCheckedValues(next.checkedValues);
		onChange(next.values);
	};
	return (
		<Popover open={open && !disabled} onOpenChange={changeOpen}>
			<PopoverAnchor asChild>
				<InputGroup ref={anchor}>
					{selection.length > 0 && (
						<InputGroupAddon>
							<div className="flex max-w-48 items-center gap-1 overflow-x-auto">
								{selection.map((item) => (
									<Badge key={item.value} variant="secondary" asChild>
										<button
											type="button"
											disabled={disabled}
											title={item.path.join(" / ")}
											aria-label={labels.remove(item.label)}
											onClick={() => change(item.value, false)}
										>
											{item.label}
											<X data-icon="inline-end" />
										</button>
									</Badge>
								))}
							</div>
						</InputGroupAddon>
					)}
					<InputGroupInput
						id={id}
						role="combobox"
						aria-label={labels.search}
						aria-expanded={open && !disabled}
						aria-controls={menuId}
						aria-haspopup="dialog"
						autoComplete="off"
						disabled={disabled}
						value={open ? query : ""}
						placeholder={selection.length ? "" : labels.placeholder}
						onFocus={() => changeOpen(true)}
						onClick={() => changeOpen(true)}
						onKeyDown={(event) => {
							if (event.key === "ArrowDown") {
								event.preventDefault();
								changeOpen(true);
							}
							if (event.key === "Escape") changeOpen(false);
						}}
						onChange={(event) => {
							if (!open) changeOpen(true);
							setQuery(event.target.value);
						}}
					/>
					<InputGroupAddon align="inline-end">
						{selection.length > 0 && (
							<InputGroupButton
								disabled={disabled}
								size="icon-xs"
								aria-label={labels.clear}
								onClick={() => {
									setCheckedValues([]);
									onChange([]);
								}}
							>
								<X />
							</InputGroupButton>
						)}
						<InputGroupButton
							disabled={disabled}
							size="icon-xs"
							aria-label={labels.menu}
							aria-expanded={open && !disabled}
							onClick={() => changeOpen(!open)}
						>
							<ChevronDown />
						</InputGroupButton>
					</InputGroupAddon>
				</InputGroup>
			</PopoverAnchor>
			<PopoverContent
				id={menuId}
				size="fit"
				align="start"
				aria-label={labels.menu}
				onOpenAutoFocus={(event) => event.preventDefault()}
				onInteractOutside={(event) => {
					if (
						event.target instanceof Node &&
						anchor.current?.contains(event.target)
					)
						event.preventDefault();
				}}
			>
				{query ? (
					<CustomerProductSearchResults
						results={catalog.searchLeaves(query)}
						checked={state.checked}
						onCheckedChange={change}
						disabled={disabled}
						menuLabel={labels.menu}
						emptyLabel={labels.empty}
					/>
				) : (
					<CustomerProductCascaderMenus
						options={options}
						expandedPath={path}
						checked={state.checked}
						onExpandedPathChange={setPath}
						onCheckedChange={change}
						disabled={disabled}
						menuLabel={labels.menu}
						expandLabel={labels.expand}
					/>
				)}
			</PopoverContent>
		</Popover>
	);
}
