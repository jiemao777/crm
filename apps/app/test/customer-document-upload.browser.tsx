import { Button } from "@crm/ui/components/button";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerDocumentUpload } from "../components/crm/customer-document-upload";
import { LanguageProvider } from "../lib/i18n";

function Fixture() {
	const [working, setWorking] = useState(false);
	const [completed, setCompleted] = useState(0);
	return (
		<>
			<Button disabled={working}>切换目录</Button>
			<CustomerDocumentUpload
				userId="upload-fixture-user"
				companyId="fixture"
				folderId={null}
				publicPool={false}
				allowed
				onWorkingChange={setWorking}
				onPermissionChanged={async () => {}}
				onUploaded={async () => {
					setCompleted((value) => value + 1);
				}}
			/>
			<p>完成次数：{completed}</p>
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(
	<QueryClientProvider client={new QueryClient()}>
		<LanguageProvider initialLanguage="zh">
			<Fixture />
		</LanguageProvider>
	</QueryClientProvider>,
);
