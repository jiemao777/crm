import { Button } from "@crm/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { PathParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { createRoot } from "react-dom/client";
import { CustomerDuplicateSearch } from "../components/crm/customer-duplicate-search";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function Fixture() {
	const trpc = useTRPC();
	const client = useQueryClient();
	async function control(action: string) {
		await fetch(`/control/${action}`, { method: "POST" });
		if (["revoke", "duplicate-revoke", "duplicate-restore"].includes(action))
			await client.invalidateQueries({ queryKey: trpc.access.me.queryKey() });
	}
	return (
		<>
			<Button onClick={() => void control("fail")}>模拟查询失败</Button>
			<Button onClick={() => void control("recover")}>恢复查询</Button>
			<Button onClick={() => void control("revoke")}>撤销读取权限</Button>
			<Button onClick={() => void control("duplicate-revoke")}>
				撤销查重权限
			</Button>
			<Button onClick={() => void control("duplicate-restore")}>
				恢复查重权限
			</Button>
			<Button onClick={() => void control("save-fail")}>
				模拟偏好保存失败
			</Button>
			<Button onClick={() => void control("save-recover")}>恢复偏好保存</Button>
			<Button onClick={() => void control("remote-preference")}>
				模拟其他页面更新
			</Button>
			<CustomerDuplicateSearch />
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw Error("Missing search fixture root");
createRoot(root).render(
	<PathParamsContext.Provider value={{ slug: "okki-test" }}>
		<LanguageProvider initialLanguage="zh">
			<TRPCReactProvider>
				<Fixture />
			</TRPCReactProvider>
		</LanguageProvider>
	</PathParamsContext.Provider>,
);
