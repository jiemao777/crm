import { Button } from "@crm/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { CustomerResourceSharing } from "../components/crm/customer-resource-sharing";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

function Fixture() {
	const client = useQueryClient();
	async function role(value: string) {
		await fetch(`/fixture/role?value=${value}`, { method: "POST" });
		await client.invalidateQueries();
	}
	return (
		<>
			<Button onClick={() => void role("manager")}>测试管理</Button>
			<Button onClick={() => void role("reader")}>测试只读</Button>
			<Button onClick={() => void role("none")}>撤销读取</Button>
			<Button
				onClick={() => void fetch("/fixture/conflict", { method: "POST" })}
			>
				模拟版本变化
			</Button>
			<CustomerResourceSharing companyId="fixture-company" />
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
