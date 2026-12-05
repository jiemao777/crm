import { Button } from "@crm/ui/components/button";
import {
	SettingsContent,
	SettingsSection,
} from "@crm/ui/components/settings-workspace";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerExportTaskList } from "../components/crm/customer-export-tasks";
import type { RouterOutputs } from "../lib/trpc/types";

type ExportJob = RouterOutputs["customerExportJobs"]["history"]["rows"][number];
function Fixture() {
	const [available, setAvailable] = useState(false);
	const [downloads, setDownloads] = useState<string[]>([]);
	const [rows, setRows] = useState<ExportJob[]>([
		{
			id: "queued",
			name: "排队测试任务",
			status: "QUEUED",
			total: 1001,
			attempts: 0,
			failureCode: null,
			createdAt: "2026-10-10T01:00:00Z",
			operator: "Fixture operator",
			updatedAt: "2026-10-10T01:00:00Z",
			completedAt: null,
		},
		{
			id: "completed",
			name: "完成测试任务",
			status: "COMPLETED",
			total: 2,
			attempts: 1,
			failureCode: null,
			createdAt: "2026-10-10T01:00:00Z",
			operator: "Fixture operator",
			updatedAt: "2026-10-10T01:01:00Z",
			completedAt: "2026-10-10T01:01:00Z",
		},
		{
			id: "failed",
			name: "权限失败任务",
			status: "FAILED",
			total: 1,
			attempts: 1,
			failureCode: "ACCESS_DENIED",
			createdAt: "2026-10-10T01:00:00Z",
			operator: "Fixture operator",
			updatedAt: "2026-10-10T01:01:00Z",
			completedAt: null,
		},
	]);
	return (
		<SettingsContent>
			<SettingsSection id="export-fixture">
				<h1>隔离导出任务列表</h1>
				<Button onClick={() => setAvailable(!available)}>切换下载能力</Button>
				<CustomerExportTaskList
					rows={rows}
					zh
					busy={false}
					canDownload={available}
					onCancel={(id) =>
						setRows((current) =>
							current.map((row) =>
								row.id === id ? { ...row, status: "CANCELED" } : row,
							),
						)
					}
					onDownload={(id) => setDownloads((current) => [...current, id])}
				/>
				<pre>{JSON.stringify({ downloads, database: "none" })}</pre>
			</SettingsSection>
		</SettingsContent>
	);
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(<Fixture />);
