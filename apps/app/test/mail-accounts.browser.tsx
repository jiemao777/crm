import { Toaster } from "@crm/ui/components/sonner";
import { createRoot } from "react-dom/client";
import { MailAccountSettings } from "../app/(app)/[slug]/settings/mail-accounts/mail-account-settings";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Missing isolated mail accounts fixture root.");
createRoot(root).render(
	<LanguageProvider
		initialLanguage={root.dataset.language === "en" ? "en" : "zh"}
	>
		<TRPCReactProvider>
			<MailAccountSettings />
			<Toaster />
		</TRPCReactProvider>
	</LanguageProvider>,
);
