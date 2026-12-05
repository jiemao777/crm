import { CustomerRecordPanel } from "@crm/ui/components/customer-record-panel";
import { createRoot } from "react-dom/client";
import { CustomerDocuments } from "../components/crm/customer-documents";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(
	<TRPCReactProvider>
		<LanguageProvider
			initialLanguage={
				new URLSearchParams(location.search).get("language") === "en"
					? "en"
					: "zh"
			}
		>
			<p role="status">隔离测试数据 · 不连接业务数据库</p>
			<div style={{ width: "min(600px, 100%)", height: "90vh" }}>
				<CustomerRecordPanel kind="documents">
					<CustomerDocuments companyId="fixture" />
				</CustomerRecordPanel>
			</div>
		</LanguageProvider>
	</TRPCReactProvider>,
);
