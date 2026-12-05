"use client";

import { CustomerProfile } from "@crm/ui/components/customer-approved";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

export type SavedCompanyProfile = {
	name: string;
	website?: string | null;
	domain?: string | null;
	industry?: string | null;
	country?: string | null;
	address?: string | null;
	city?: string | null;
	stateCode?: string | null;
};

export function CustomerCompanyCard({
	company,
}: {
	company: SavedCompanyProfile;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const fields: [string, string | null | undefined][] = [
		[text("客户名称", "Customer name"), company.name],
		[text("网站", "Website"), company.website],
		[text("域名", "Domain"), company.domain],
		[text("行业", "Industry"), company.industry],
		[text("国家", "Country"), company.country],
		[text("省/州", "State / province"), company.stateCode],
		[text("城市", "City"), company.city],
		[text("地址", "Address"), company.address],
	];
	return (
		<CustomerProfile
			title={company.name}
			source={
				language === "zh-Hant" ? "本地資料" : text("本地资料", "Saved profile")
			}
			description={text(
				"仅展示已保存的客户资料，未进行外部企业匹配或工商资料查询。",
				"Saved customer details only. No external company matching or business-registry lookup.",
			)}
			fields={fields
				.slice(1)
				.filter(([, value]) => value?.trim())
				.map(([label, value]) => ({
					label,
					value: value?.trim() ? value : text("未填写", "Not provided"),
				}))}
		/>
	);
}
