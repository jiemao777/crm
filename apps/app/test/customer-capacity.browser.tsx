import { Button } from "@crm/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { CustomerCapacitySettings } from "../app/(app)/[slug]/companies/settings/customer-capacity-settings";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

function Fixture() {
	const client = useQueryClient();
	const role = async (value: string) => {
		await fetch("/fixture/role", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ role: value }),
		});
		await client.invalidateQueries();
	};
	return (
		<>
			<Button onClick={() => void role("admin")}>测试可编辑</Button>
			<Button onClick={() => void role("reader")}>测试只读</Button>
			<Button onClick={() => void role("none")}>撤销读取</Button>
			<CustomerCapacitySettings />
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing isolated capacity fixture root");
createRoot(root).render(
	<LanguageProvider
		initialLanguage={
			new URLSearchParams(location.search).get("language") === "en"
				? "en"
				: "zh"
		}
	>
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
