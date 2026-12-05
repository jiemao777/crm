import { Toaster } from "@crm/ui/components/sonner";
import { useQuery } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { CustomerComposeButton } from "../components/crm/customer-compose-button";
import { CustomerPoolProfileEdit } from "../components/crm/customer-pool-profile-edit";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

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
	const trpc = useTRPC();
	const profile = useQuery(
		trpc.customerPool.byId.queryOptions({ companyId: "fixture-customer" }),
	);
	const mode = new URLSearchParams(location.search).get("case");
	const recipients =
		mode === "empty"
			? [{ email: null, name: "No email" }]
			: mode === "fallback"
				? [
						{ email: null, name: "Contact without email" },
						{ email: "fallback@example.test", name: "Fallback" },
					]
				: [
						{ email: "other@example.test", name: "Other" },
						{ email: "primary@example.test", name: "Primary", primary: true },
					];
	return (
		<main>
			<CustomerComposeButton recipients={recipients} />
			{profile.data ? (
				<>
					<p id="saved-city">{profile.data.city}</p>
					<CustomerPoolProfileEdit customer={profile.data} />
				</>
			) : null}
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
