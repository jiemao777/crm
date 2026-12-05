import { Toaster } from "@crm/ui/components/sonner";
import { createRoot } from "react-dom/client";
import { CustomerComposeButton } from "../components/crm/customer-compose-button";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root?.dataset.token || !root.dataset.session)
	throw Error("Memory fixture session required");
const originalFetch = window.fetch.bind(window);
window.fetch = Object.assign(
	(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const url = new URL(
			input instanceof Request ? input.url : String(input),
			location.href,
		);
		if (
			url.origin !== location.origin ||
			!["/api/trpc", "/probe", "/shutdown"].some((path) =>
				url.pathname.startsWith(path),
			)
		)
			return Promise.reject(Error("External requests blocked"));
		const headers = new Headers(init?.headers);
		headers.set("x-fixture-token", root.dataset.token ?? "");
		headers.set("x-fixture-session", root.dataset.session ?? "");
		return originalFetch(input, { ...init, headers });
	},
	window.fetch,
);

function Fixture() {
	const contacts = [
		{ id: "primary", email: "primary@example.test", name: "Primary" },
		{ id: "chosen", email: "chosen@example.test", name: "Chosen contact" },
		{ id: "empty", email: null, name: "Contact without email" },
	];
	return (
		<main>
			{contacts.map((contact) => (
				<section key={contact.id} aria-label={contact.name}>
					<h2>{contact.name}</h2>
					<CustomerComposeButton
						recipients={[{ email: contact.email, name: contact.name }]}
					/>
				</section>
			))}
		</main>
	);
}

createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
			<Toaster />
		</TRPCReactProvider>
	</LanguageProvider>,
);
