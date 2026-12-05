import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SendRecovery } from "../app/(app)/[slug]/mail/send-recovery";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root?.dataset.token) throw new Error("Fixture token required");
const token = root.dataset.token;
const originalFetch = window.fetch.bind(window);
window.fetch = Object.assign(
	(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const headers = new Headers(init?.headers);
		headers.set("x-fixture-token", token);
		return originalFetch(input, { ...init, headers });
	},
	window.fetch,
);
function Fixture() {
	const [open, setOpen] = useState(false);
	return <SendRecovery open={open} onOpenChange={setOpen} />;
}
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
