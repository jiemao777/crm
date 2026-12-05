"use client";

import { customerImportCountries } from "@crm/db/customer-import-countries";
import { Button } from "@crm/ui/components/button";
import {
	Command,
	CommandEmpty,
	CommandInput,
	CommandItem,
	CommandList,
} from "@crm/ui/components/command";
import { CountryFlag } from "@crm/ui/components/country-flag";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

const OPTIONS = customerImportCountries.map((country) => ({
	value: country.chinese,
	label: `${country.chinese} (${country.english})`,
	code: country.iso2,
	keywords: [country.english, country.iso2, country.iso3],
}));

export function CustomerCountrySelect({
	id,
	value,
	onChange,
	disabled = false,
	placeholder,
	showFlag = false,
}: {
	id?: string;
	value: string;
	onChange: (value: string) => void;
	disabled?: boolean;
	placeholder?: string;
	showFlag?: boolean;
}) {
	const { language } = useLanguage();
	const [open, setOpen] = useState(false);
	const selected = OPTIONS.find((option) => option.value === value);
	const label = value
		? (selected?.label ??
			localizeUiText(language, `当前值：${value}`, `Current: ${value}`))
		: (placeholder ?? localizeUiText(language, "请选择", "Select"));
	return (
		<Popover open={open && !disabled} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					id={id}
					type="button"
					variant="outline"
					className="w-full justify-between rounded-sm px-3 font-normal shadow-none"
					disabled={disabled}
				>
					<span className="truncate">
						{showFlag && selected ? (
							<CountryFlag code={selected.code} name={label} />
						) : (
							label
						)}
					</span>
					<ChevronDown className="size-4 shrink-0 text-muted-foreground" />
				</Button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-[280px] p-0">
				<Command>
					<CommandInput
						placeholder={localizeUiText(
							language,
							"搜索国家或地区",
							"Search country",
						)}
					/>
					<CommandList>
						<CommandEmpty>
							{localizeUiText(
								language,
								"没有匹配的国家或地区",
								"No matching country",
							)}
						</CommandEmpty>
						{OPTIONS.map((option) => (
							<CommandItem
								key={option.value}
								value={option.value}
								keywords={option.keywords}
								data-checked={option.value === value}
								onSelect={() => {
									onChange(option.value);
									setOpen(false);
								}}
							>
								{showFlag ? (
									<CountryFlag code={option.code} name={option.label} />
								) : (
									option.label
								)}
							</CommandItem>
						))}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
