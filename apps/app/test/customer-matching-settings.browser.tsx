import { Button } from "@crm/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { CustomerMatchingSettings } from "../app/(app)/[slug]/companies/settings/customer-matching-settings";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function Fixture() {
	const client = useQueryClient();
	const trpc = useTRPC();
	const change = async (action: string) => {
		const response = await fetch(`/fixture/${action}`, { method: "POST" });
		if (!response.ok) throw new Error("Fixture action failed");
		await Promise.all([
			client.invalidateQueries({ queryKey: trpc.access.pathKey() }),
			client.invalidateQueries({ queryKey: trpc.customerMatching.pathKey() }),
		]);
	};
	return (
		<>
			<Button onClick={() => void change("concurrent")}>模拟并发修改</Button>
			<Button onClick={() => void change("revoke-manage")}>撤销管理权</Button>
			<Button onClick={() => void change("revoke-read")}>撤销读取权</Button>
			<CustomerMatchingSettings />
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(
	<TRPCReactProvider>
		<Fixture />
	</TRPCReactProvider>,
);
