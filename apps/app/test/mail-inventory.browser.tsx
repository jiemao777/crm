import { Button } from "@crm/ui/components/button";
import {
	MailOrganizationActions,
	MailOrganizationHint,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MailPermissionInventory } from "../app/(app)/[slug]/settings/access-hierarchy/mail-permission-inventory";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function InventoryFixture() {
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	const [action, setAction] = useState("尚未操作");
	async function changeAccess(path: "/revoke" | "/restore") {
		await fetch(path, { method: "POST" });
		await queryClient.invalidateQueries({
			queryKey: trpc.accessHierarchy.mailInventory.pathKey(),
		});
		setAction(path === "/revoke" ? "内存盘点权限已撤销" : "内存盘点权限已恢复");
	}
	return (
		<MailOrganizationStack>
			<MailOrganizationHint>
				邮件权限盘点内存验收：使用真实组件，仅连接本机内存数据。
			</MailOrganizationHint>
			<MailOrganizationActions>
				<Button variant="outline" onClick={() => void changeAccess("/revoke")}>
					撤销盘点权限
				</Button>
				<Button variant="outline" onClick={() => void changeAccess("/restore")}>
					恢复盘点权限
				</Button>
			</MailOrganizationActions>
			<output id="inventory-fixture-action">{action}</output>
			<MailPermissionInventory />
		</MailOrganizationStack>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing mail inventory fixture root.");
createRoot(root).render(
	<LanguageProvider
		initialLanguage={root.dataset.language === "en" ? "en" : "zh"}
	>
		<TRPCReactProvider>
			<InventoryFixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
