import { createRoot } from "react-dom/client";
import { CustomerImportTasks } from "../app/(app)/[slug]/companies/settings/customer-import-tasks";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw Error("Missing import fixture root");
createRoot(root).render(
	<LanguageProvider
		initialLanguage={root.dataset.language === "en" ? "en" : "zh"}
	>
		<TRPCReactProvider>
			<CustomerImportTasks jobId="fixture-job" select={() => {}} />
		</TRPCReactProvider>
	</LanguageProvider>,
);
