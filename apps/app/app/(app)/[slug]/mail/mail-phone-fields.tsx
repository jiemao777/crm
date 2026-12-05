"use client";

import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

const PHONE_CODES = [
	"+1",
	"+7",
	"+20",
	"+27",
	"+30",
	"+31",
	"+32",
	"+33",
	"+34",
	"+39",
	"+41",
	"+43",
	"+44",
	"+45",
	"+46",
	"+47",
	"+48",
	"+49",
	"+52",
	"+55",
	"+60",
	"+61",
	"+62",
	"+64",
	"+65",
	"+66",
	"+81",
	"+82",
	"+84",
	"+86",
	"+90",
	"+91",
	"+92",
	"+94",
	"+254",
	"+351",
	"+353",
	"+358",
	"+880",
	"+966",
	"+971",
	"+972",
] as const;

export function MailPhoneFields({
	id,
	code,
	phone,
	onCode,
	onPhone,
	disabled,
	className,
}: {
	id: string;
	code: string;
	phone: string;
	onCode: (value: string) => void;
	onPhone: (value: string) => void;
	disabled?: boolean;
	className?: string;
}) {
	const { language } = useLanguage();
	const codeLabel = localizeUiText(language, "电话区号", "Calling code");
	return (
		<div data-slot="mail-research-phone" className={className}>
			<Select
				disabled={disabled}
				value={code || "none"}
				onValueChange={(value) => onCode(value === "none" ? "" : value)}
			>
				<SelectTrigger aria-label={codeLabel}>
					<SelectValue placeholder={codeLabel} />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="none">{codeLabel}</SelectItem>
					{[...new Set([...PHONE_CODES, ...(code ? [code] : [])])].map(
						(value) => (
							<SelectItem key={value} value={value}>
								{value}
							</SelectItem>
						),
					)}
				</SelectContent>
			</Select>
			<Input
				id={id}
				type="tel"
				disabled={disabled}
				maxLength={80}
				placeholder={localizeUiText(language, "电话号码", "Phone number")}
				value={phone}
				onChange={(event) => onPhone(event.target.value)}
			/>
		</div>
	);
}
