import { Button } from "@crm/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { NuqsAdapter } from "nuqs/adapters/react";
import { createRoot } from "react-dom/client";
import { CustomerSettings } from "../app/(app)/[slug]/companies/settings/customer-settings";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function Fixture() {
	const client = useQueryClient();
	const trpc = useTRPC();
	const revoke = async () => {
		const response = await fetch("/fixture/revoke-read", { method: "POST" });
		if (!response.ok) throw new Error("Fixture action failed");
		await client.invalidateQueries({ queryKey: trpc.access.pathKey() });
	};
	return (
		<>
			<Button onClick={() => void revoke()}>撤销配置读取权</Button>
			<CustomerSettings area="customer" />
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(
	<NuqsAdapter>
		<TRPCReactProvider>
			<LanguageProvider initialLanguage="zh">
				<Fixture />
			</LanguageProvider>
		</TRPCReactProvider>
	</NuqsAdapter>,
);
