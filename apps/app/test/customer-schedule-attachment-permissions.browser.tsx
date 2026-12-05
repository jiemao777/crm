import { Button } from "@crm/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
	CustomerScheduleAttachments,
	type ScheduleAttachment,
} from "../components/crm/customer-schedule-attachments";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function Fixture() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [selected, setSelected] = useState<ScheduleAttachment[]>([]);
	return (
		<>
			<Button
				onClick={async () => {
					const response = await fetch("/fixture/read-permission", {
						method: "POST",
					});
					if (!response.ok) throw new Error("Fixture permission update failed");
					await Promise.all([
						client.invalidateQueries({ queryKey: trpc.access.me.pathKey() }),
						client.invalidateQueries({
							queryKey: trpc.access.recordPermissions.pathKey(),
						}),
					]);
				}}
			>
				切换文档读取权限
			</Button>
			<CustomerScheduleAttachments
				companyId="rows"
				selected={selected}
				onChange={setSelected}
				disabled={false}
				uploadAllowed={false}
				onWorkingChange={() => {}}
				remarks={<p>隔离附件权限验收</p>}
			/>
		</>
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
