"use client";

import { Button } from "@crm/ui/components/button";
import {
	type CustomerDetailVersion,
	useCustomerDetailVersion,
} from "@/lib/customer-detail-version";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

const OPTIONS: {
	value: CustomerDetailVersion;
	chinese: string;
	english: string;
}[] = [
	{ value: "classic", chinese: "经典版", english: "Classic" },
	{ value: "v5", chinese: "新版", english: "New" },
];

export function CustomerDetailVersionToggle() {
	const { version, setVersion } = useCustomerDetailVersion();
	const { language } = useLanguage();

	return (
		<div
			role="group"
			aria-label={localizeUiText(
				language,
				"客户详情版本",
				"Customer detail version",
			)}
			className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-control-border bg-card p-0.5"
		>
			{OPTIONS.map((option) => {
				const active = version === option.value;
				return (
					<Button
						key={option.value}
						type="button"
						size="xs"
						variant={active ? "secondary" : "ghost"}
						aria-pressed={active}
						onClick={() => setVersion(option.value)}
					>
						{localizeUiText(language, option.chinese, option.english)}
					</Button>
				);
			})}
		</div>
	);
}
