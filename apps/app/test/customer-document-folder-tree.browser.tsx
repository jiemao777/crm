import { Button } from "@crm/ui/components/button";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerDocumentFolderTree } from "../components/crm/customer-document-folder-tree";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

function Fixture() {
	const [selected, setSelected] = useState<string | null | undefined>();
	const [disabled, setDisabled] = useState(false);
	const [permissionVersion, setPermissionVersion] = useState(1);
	return (
		<>
			<Button onClick={() => setDisabled((value) => !value)}>
				切换上传锁定
			</Button>
			<Button
				onClick={async () => {
					const response = await fetch("/fixture/permission", {
						method: "POST",
					});
					if (!response.ok) throw new Error("Fixture permission update failed");
					setPermissionVersion((value) => value + 1);
				}}
			>
				切换目录读取权限
			</Button>
			<p>
				当前选择：{selected === undefined ? "全部" : (selected ?? "根目录")}
			</p>
			<CustomerDocumentFolderTree
				key={permissionVersion}
				companyId="fixture"
				publicPool={false}
				permissionKey={`fixture-${permissionVersion}`}
				selected={selected}
				disabled={disabled}
				onSelect={setSelected}
			/>
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(
	<TRPCReactProvider>
		<LanguageProvider initialLanguage="zh">
			<Fixture />
		</LanguageProvider>
	</TRPCReactProvider>,
);
