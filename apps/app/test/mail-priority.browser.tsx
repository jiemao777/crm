import { Button } from "@crm/ui/components/button";
import { TooltipProvider } from "@crm/ui/components/tooltip";
import { Toaster } from "@crm/ui/components/sonner";
import { useQuery } from "@tanstack/react-query";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
	PathnameContext,
	PathParamsContext,
	SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { NuqsAdapter } from "nuqs/adapters/react";
import { Component, useState } from "react";
import { createRoot } from "react-dom/client";
import { ComposeWindow } from "../app/(app)/[slug]/mail/compose/compose-window";
import { ComposeDialog } from "../app/(app)/[slug]/mail/compose-dialog";
import { MailAutomationDialog } from "../app/(app)/[slug]/mail/mail-automation-dialog";
import { composeFromDraft, Mailbox } from "../app/(app)/[slug]/mail/mailbox";
import { MailSettings } from "../app/(app)/[slug]/settings/mail/mail-settings";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root?.dataset.token || !root.dataset.session)
	throw Error("Memory fixture session required");
const token = root.dataset.token;
const sessionId = root.dataset.session;
const originalFetch = window.fetch.bind(window);
window.fetch = Object.assign(
	(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const url = new URL(
			input instanceof Request ? input.url : String(input),
			location.href,
		);
		if (
			url.origin !== location.origin ||
			(!url.pathname.startsWith("/api/trpc") &&
				!["/probe", "/shutdown"].includes(url.pathname))
		)
			return Promise.reject(Error("External requests blocked"));
		const headers = new Headers(init?.headers);
		headers.set("x-fixture-token", token);
		headers.set("x-fixture-session", sessionId);
		return originalFetch(input, { ...init, headers });
	},
	window.fetch,
);
const router = {
	back: () => history.back(),
	forward: () => history.forward(),
	refresh: () => {},
	push: (url: string) => history.pushState(null, "", url),
	replace: (url: string) => history.replaceState(null, "", url),
	prefetch: async () => {},
	hmrRefresh: () => {},
};

class FixtureErrorBoundary extends Component<
	{ children: React.ReactNode },
	{ error: string | null }
> {
	state = { error: null };
	static getDerivedStateFromError(error: Error) {
		return { error: error.stack ?? error.message };
	}
	render() {
		return this.state.error ? (
			<pre role="alert">{this.state.error}</pre>
		) : (
			this.props.children
		);
	}
}

function Fixture() {
	const trpc = useTRPC();
	const [mode, setMode] = useState(root?.dataset.page ?? "compose");
	const [composeOpen, setComposeOpen] = useState(false);
	const [queueOpen, setQueueOpen] = useState(true);
	const draft = useQuery(
		trpc.google.draft.queryOptions({ draftId: "compose-defaults-new" }),
	);
	const prefs = useQuery(trpc.mailSettings.preferences.queryOptions({}));
	return (
		<main>
			<p>仅本机合成数据；真实组件交互验证；无数据库、无发信。</p>
			<nav>
				{["compose", "settings", "mailbox", "queue"].map((value) => (
					<Button
						key={value}
						onClick={() => {
							setComposeOpen(false);
							setMode(value);
						}}
					>
						{value}
					</Button>
				))}
			</nav>
			{mode === "settings" ? (
				<MailSettings />
			) : mode === "mailbox" ? (
				<TooltipProvider>
					<Mailbox />
				</TooltipProvider>
			) : mode === "queue" ? (
				<MailAutomationDialog
					open={queueOpen}
					onOpenChange={setQueueOpen}
					bulkView={prefs.data?.effective.bulkView}
					onOpenDraft={() => {
						setQueueOpen(false);
						setMode("compose");
						setComposeOpen(true);
					}}
					onRecovery={() => {}}
				/>
			) : mode === "window" ? (
				<ComposeWindow
					draftId={new URLSearchParams(location.search).get("draftId") ?? ""}
				/>
			) : (
				<>
					<Button
						disabled={!draft.data || composeOpen}
						onClick={() => setComposeOpen(true)}
					>
						Open saved compose
					</Button>
					{composeOpen && draft.data ? (
						<ComposeDialog
							initial={composeFromDraft(draft.data)}
							inline
							onOpenChange={setComposeOpen}
							onSent={() => {
								throw Error("Sending prohibited in fixture");
							}}
						/>
					) : null}
				</>
			)}
			<Toaster />
		</main>
	);
}

createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<AppRouterContext.Provider value={router}>
			<PathParamsContext.Provider value={{ slug: "qa" }}>
				<PathnameContext.Provider value={location.pathname}>
					<SearchParamsContext.Provider
						value={new URLSearchParams(location.search)}
					>
						<NuqsAdapter>
							<TRPCReactProvider>
								<FixtureErrorBoundary>
									<Fixture />
								</FixtureErrorBoundary>
							</TRPCReactProvider>
						</NuqsAdapter>
					</SearchParamsContext.Provider>
				</PathnameContext.Provider>
			</PathParamsContext.Provider>
		</AppRouterContext.Provider>
	</LanguageProvider>,
);
