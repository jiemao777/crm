import { Button } from "@crm/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { CustomerRecycleSettings } from "../app/(app)/[slug]/settings/recycle/recycle-settings";
import { TRPCReactProvider } from "../lib/trpc/client";

function Fixture() {
	const client = useQueryClient();
	async function change(path: string, body: object) {
		const response = await fetch(path, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		});
		if (!response.ok) throw new Error("Fixture control failed");
		await client.invalidateQueries();
	}
	return (
		<>
			<Button onClick={() => void change("/fixture/role", { role: "editor" })}>
				测试可恢复
			</Button>
			<Button onClick={() => void change("/fixture/role", { role: "reader" })}>
				测试只读
			</Button>
			<Button onClick={() => void change("/fixture/role", { role: "none" })}>
				撤销回收箱资格
			</Button>
			<Button onClick={() => void change("/fixture/failure", {})}>
				模拟一次恢复失败
			</Button>
			<CustomerRecycleSettings />
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing recycle fixture root");
createRoot(root).render(
	<TRPCReactProvider>
		<Fixture />
	</TRPCReactProvider>,
);
