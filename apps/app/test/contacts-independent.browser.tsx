import { Toaster } from "@crm/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { NuqsAdapter } from "nuqs/adapters/react";
import { createRoot } from "react-dom/client";
import { ContactsTable } from "../app/(app)/[slug]/contacts/contacts-table";
import { ContactSheet } from "../components/crm/record-sheet/contact-sheet";
import { useRecordStack } from "../components/crm/record-sheet/record-stack";
import { DetailSheet } from "../components/detail-sheet";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root?.dataset.token) throw Error("Isolated fixture token required");
const originalFetch = window.fetch.bind(window);
window.fetch = Object.assign(
	(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const url = new URL(
			input instanceof Request ? input.url : String(input),
			location.href,
		);
		if (
			url.origin !== location.origin ||
			!["/api/trpc", "/fixture", "/shutdown"].some((path) =>
				url.pathname.startsWith(path),
			)
		)
			return Promise.reject(Error("External requests blocked"));
		const headers = new Headers(init?.headers);
		headers.set("x-fixture-token", root.dataset.token ?? "");
		return originalFetch(input, { ...init, headers });
	},
	window.fetch,
);

function Fixture() {
	const { top, closeAll } = useRecordStack();
	const cache = useQueryClient();
	const change = async (mode: string) => {
		await fetch("/fixture", { method: "POST", body: JSON.stringify({ mode }) });
		await cache.invalidateQueries(
			mode === "grants-only"
				? {
						predicate: (query) =>
							JSON.stringify(query.queryKey).includes('"access"'),
					}
				: undefined,
		);
	};
	const controls = (
		<nav aria-label="Fixture controls">
			<button type="button" onClick={() => void change("read-only")}>
				Revoke write
			</button>
			<button type="button" onClick={() => void change("none")}>
				Revoke read
			</button>
			<button type="button" onClick={() => void change("grants-only")}>
				Revoke read grants
			</button>
			<button type="button" onClick={() => void change("full")}>
				Restore access
			</button>
			<button type="button" onClick={() => void change("delete-denied")}>
				Deny next delete
			</button>
		</nav>
	);
	return (
		<main>
			<h1>Isolated independent contacts</h1>
			{controls}
			<section aria-label="Contacts list">
				<ContactsTable />
			</section>
			<DetailSheet
				open={top?.kind === "contact"}
				onOpenChange={(open) => {
					if (!open) closeAll();
				}}
				size="workspace"
			>
				{controls}
				{top?.kind === "contact" ? (
					<section aria-label="Contact detail">
						<ContactSheet key={top.id} contactId={top.id} />
					</section>
				) : null}
			</DetailSheet>
		</main>
	);
}

createRoot(root).render(
	<NuqsAdapter>
		<LanguageProvider initialLanguage="en">
			<TRPCReactProvider>
				<Fixture />
				<Toaster />
			</TRPCReactProvider>
		</LanguageProvider>
	</NuqsAdapter>,
);
