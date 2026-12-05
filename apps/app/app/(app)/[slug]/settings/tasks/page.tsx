import { CustomerFollowTaskRuleSettings } from "../../companies/settings/customer-follow-task-rule-settings";
import { CustomerMailReplyTaskRuleSettings } from "../../companies/settings/customer-mail-reply-task-rule-settings";
import { CustomerTaskRuleSettings } from "../../companies/settings/customer-task-rule-settings";
import { EnterpriseSettingsPage } from "../enterprise-settings-page";

export default async function TaskSettingsPage({
	searchParams,
}: PageProps<"/[slug]/settings/tasks">) {
	const { rule } = await searchParams;
	return (
		<EnterpriseSettingsPage title="nav.taskSettings" variant="card">
			{rule === "mail" ? (
				<CustomerMailReplyTaskRuleSettings />
			) : rule === "follow" ? (
				<CustomerFollowTaskRuleSettings />
			) : (
				<CustomerTaskRuleSettings standalone />
			)}
		</EnterpriseSettingsPage>
	);
}
