"use client";

import { contactDisplayName } from "@crm/db/contact-display-name";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { CustomerProfile } from "@crm/ui/components/customer-approved";
import { useLanguage } from "@/lib/i18n";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";

export function CustomerResearch({
	company,
	onOpenAssistant,
}: {
	company: RouterOutputs["companies"]["byId"];
	onOpenAssistant: () => void;
}) {
	const { language } = useLanguage();
	const contact =
		company.contacts.find((person) => person.id === company.primaryContactId) ??
		company.contacts[0];
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	return (
		<>
			<Alert>
				<AlertDescription>
					{text(
						"结构化 AI 背调报告尚未接入。下方仅展示已保存的客户资料，未执行邮箱有效性校验、社媒或外部公司信息挖掘。",
						"Structured AI research reports are not connected. The saved details below have not been validated against email, social or external company sources.",
					)}
				</AlertDescription>
			</Alert>
			<section data-slot="customer-business-section">
				<h3>
					{text("1. 输入资料（待验证）", "1. Input details (unverified)")}
				</h3>
				<CustomerProfile
					source={text("本地记录", "Local record")}
					description={null}
					title={text("已保存信息", "Saved information")}
					fields={[
						{ label: text("公司名称", "Company name"), value: company.name },
						{
							label: text("邮箱", "Email"),
							value: contact?.email ?? company.email ?? "—",
						},
					]}
				/>
			</section>
			<section data-slot="customer-business-section">
				<h3>{text("2. 联系人资料", "2. Contact details")}</h3>
				<CustomerProfile
					source={text("本地记录", "Local record")}
					description={null}
					title={text("已保存联系人", "Saved contact")}
					fields={[
						{
							label: text("联系人姓名", "Name"),
							value: contact ? contactDisplayName(contact) : "—",
						},
						{ label: text("邮箱", "Email"), value: contact?.email ?? "—" },
						{ label: text("职位", "Title"), value: contact?.title ?? "—" },
					]}
				/>
			</section>
			<section data-slot="customer-business-section">
				<h3>{text("3. 公司资料", "3. Company details")}</h3>
				<CustomerProfile
					source={text("本地记录", "Local record")}
					description={null}
					title={text("已保存公司", "Saved company")}
					fields={[
						{ label: text("公司名称", "Company name"), value: company.name },
						{
							label: text("国家地区", "Country"),
							value: company.country ?? "—",
						},
						{
							label: text("公司网站", "Website"),
							value: company.website ?? "—",
						},
						{ label: text("行业", "Industry"), value: company.industry ?? "—" },
						{
							label: text("简介", "Description"),
							value: company.description ?? "—",
						},
					]}
				/>
			</section>
			<Button variant="outline" onClick={onOpenAssistant}>
				{text("打开现有 AI 助手", "Open existing AI assistant")}
			</Button>
		</>
	);
}
