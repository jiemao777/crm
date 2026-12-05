import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ComposeDialog } from "../app/(app)/[slug]/mail/compose-dialog";
import {
	emptySearch,
	MailSearchDialog,
} from "../app/(app)/[slug]/mail/mail-search-dialog";
import {
	DeliveryBadge,
	MailStatus,
} from "../app/(app)/[slug]/mail/mail-status";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
const token = root.dataset.token;
const draftId = root.dataset.draft;
if (!token || !draftId) throw new Error("Missing fixture data");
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
	const trpc = useTRPC();
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState(emptySearch);
	const [followUp, setFollowUp] = useState(false);
	const draft = useQuery(
		trpc.google.draft.queryOptions({ draftId: draftId as string }),
	);
	return (
		<>
			<MailStatus onFollowUp={() => setFollowUp(true)} />
			<MailSearchDialog value={search} onApply={setSearch} />
			<DeliveryBadge outcome="ACCEPTED" />
			<output>{JSON.stringify(search)}</output>
			{followUp && <p>Follow-up queue opened</p>}
			<button
				type="button"
				disabled={!draft.data}
				onClick={() => setOpen(true)}
			>
				Open fixture
			</button>
			<output data-testid="server-body">{draft.data?.body}</output>
			{open && draft.data ? (
				<ComposeDialog
					initial={{
						...draft.data,
						draftId: draft.data.id,
						threadId: draft.data.threadId ?? undefined,
						inReplyTo: draft.data.inReplyTo ?? undefined,
						references: draft.data.references ?? undefined,
					}}
					onOpenChange={setOpen}
					onSent={() => undefined}
				/>
			) : null}
		</>
	);
}

createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
