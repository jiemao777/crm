import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { PageShell } from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { AccessSettings } from "./access-settings";

export default async function AccessSettingsPage() {
	await requireSession();
	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader
					title="权限管理"
					description="配置业务角色、团队和数据范围，查看权限变更记录。"
				/>
				<AccessSettings />
			</SettingsPage>
		</PageShell>
	);
}
