import { Button } from "@crm/ui/components/button";
import { SettingsContent } from "@crm/ui/components/settings-workspace";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { WorkbenchScheduleReminders } from "../app/(app)/[slug]/workbench-schedule-reminders";
import { CustomerSchedules } from "../components/crm/customer-schedules";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";
import { ScheduleDesktopLeaderProbe } from "./schedule-desktop-leader.browser";
import { ScheduleDesktopRecoveryProbe } from "./schedule-desktop-recovery.browser";

function Fixture() {
	const [companyId, setCompanyId] = useState("rows");
	return (
		<SettingsContent>
			<h1>隔离客户日程验收</h1>
			<Button onClick={() => setCompanyId("rows")}>有日程</Button>
			<Button onClick={() => setCompanyId("recurring")}>周期日程</Button>
			<Button onClick={() => setCompanyId("empty")}>无日程</Button>
			<Button onClick={() => setCompanyId("error")}>权限错误</Button>
			<Button onClick={() => setCompanyId("upload-revoke")}>上传撤权</Button>
			<Button onClick={() => setCompanyId("reminders")}>日程提醒</Button>
			<Button onClick={() => setCompanyId("leader")}>通知协调</Button>
			<Button onClick={() => setCompanyId("recovery")}>提醒恢复</Button>
			{companyId === "recovery" ? (
				<ScheduleDesktopRecoveryProbe />
			) : companyId === "leader" ? (
				<ScheduleDesktopLeaderProbe />
			) : companyId === "reminders" ? (
				<WorkbenchScheduleReminders />
			) : (
				<CustomerSchedules
					key={companyId}
					companyId={companyId}
					companyName="隔离测试客户"
				/>
			)}
		</SettingsContent>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
