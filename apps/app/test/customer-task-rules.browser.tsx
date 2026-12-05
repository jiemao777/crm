import { Button } from "@crm/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { CustomerFollowTaskRuleSettings } from "../app/(app)/[slug]/companies/settings/customer-follow-task-rule-settings";
import { CustomerFollowTaskList } from "../app/(app)/[slug]/companies/tasks/customer-follow-task-list";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

function Fixture() {
	const client = useQueryClient();
	async function mode(value: string) {
		await fetch(`/fixture/mode?value=${value}`, { method: "POST" });
		await client.invalidateQueries();
	}
	return (
		<>
			<Button onClick={() => void mode("normal")}>恢复查询</Button>
			<Button onClick={() => void mode("error")}>模拟查询失败</Button>
			<Button onClick={() => void mode("readonly")}>只读权限</Button>
			<Button onClick={() => void mode("no-read")}>撤销客户读取</Button>
			<Button onClick={() => void mode("unsupported")}>未接入来源</Button>
			<Button onClick={() => void mode("member-row")}>已保存同事规则</Button>
			<Button onClick={() => void mode("missing-member")}>同事失效</Button>
			<Button onClick={() => void mode("empty-condition")}>空值验收规则</Button>
			<Button onClick={() => void mode("invalid-target")}>无效旧条件</Button>
			{new URLSearchParams(window.location.search).has("tasks") ? (
				<CustomerFollowTaskList slug="fixture" />
			) : (
				<CustomerFollowTaskRuleSettings />
			)}
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing task rules fixture root");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
