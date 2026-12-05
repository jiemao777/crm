import { createRoot } from "react-dom/client";
import { CustomerDocumentMailArchive } from "../components/crm/customer-document-mail-archive";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(
	<TRPCReactProvider>
		<LanguageProvider initialLanguage="zh">
			<CustomerDocumentMailArchive
				companyId="fixture"
				publicPool={false}
				attachment={{ id: "attachment-fixture", filename: "archive.txt" }}
				canDownload
			/>
		</LanguageProvider>
	</TRPCReactProvider>,
);
