import { Button } from "@crm/ui/components/button";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerMainProductsField } from "../components/crm/customer-main-products-field";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function Fixture() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const query = useQuery(
		trpc.companies.byId.queryOptions({ id: "fixture-company" }),
	);
	const [status, setStatus] = useState("");
	async function revoke(action: "update" | "read") {
		const response = await fetch(`/fixture/revoke-${action}`, {
			method: "POST",
		});
		if (!response.ok) throw Error("Fixture revocation failed");
		setStatus(`已撤销${action}`);
		if (action === "read") await client.invalidateQueries();
	}
	return (
		<>
			<Button onClick={() => void revoke("update")}>
				撤销编辑权限（保留旧缓存）
			</Button>
			<Button onClick={() => void revoke("read")}>撤销读取权限</Button>
			<p role="status">{status}</p>
			{query.isError ? (
				<p>客户读取已拒绝</p>
			) : query.data ? (
				<CustomerMainProductsField
					companyId="fixture-company"
					values={query.data.mainProductCategoryIds}
					selections={query.data.mainProducts}
				/>
			) : (
				<p>加载中</p>
			)}
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw Error("Missing fixture root");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
