import { createRoot } from "react-dom/client";
import { CustomerExportWorkspace } from "../components/crm/customer-export-workspace";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<CustomerExportWorkspace />
		</TRPCReactProvider>
	</LanguageProvider>,
);
