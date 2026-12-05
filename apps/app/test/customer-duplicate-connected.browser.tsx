import { Button } from "@crm/ui/components/button";
import { Toaster } from "@crm/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { CustomerDuplicateRuleSettings } from "../app/(app)/[slug]/companies/settings/customer-duplicate-rule-settings";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function Fixture() {
	const client = useQueryClient();
	const trpc = useTRPC();
	async function control(action: string) {
		await fetch(`/control/${action}`, { method: "POST" });
		if (action === "revoke")
			await client.invalidateQueries({ queryKey: trpc.access.me.queryKey() });
	}
	return (
		<>
			<Button onClick={() => void control("conflict")}>模拟版本冲突</Button>
			<Button onClick={() => void control("revoke")}>撤销管理权限</Button>
			<CustomerDuplicateRuleSettings
				scenario={
					new URLSearchParams(location.search).get("view") === "matrix"
						? "CUSTOMER"
						: undefined
				}
			/>
			<Toaster />
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw Error("Missing connected fixture root");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
