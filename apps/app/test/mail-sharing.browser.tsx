import { createRoot } from "react-dom/client";
import { MailSharing } from "../app/(app)/[slug]/settings/connections/mail-sharing";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Missing test root");
const actor = root.dataset.actor;
const token = root.dataset.token;
if (!actor || !token) throw new Error("Missing fixture identity");
const originalFetch = window.fetch.bind(window);
window.fetch = Object.assign(
	(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const headers = new Headers(init?.headers);
		headers.set("x-fixture-actor", actor);
		headers.set("x-fixture-token", token);
		return originalFetch(input, { ...init, headers });
	},
	window.fetch,
);

createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<MailSharing userId={actor} />
		</TRPCReactProvider>
	</LanguageProvider>,
);
