import { Toaster } from "@crm/ui/components/sonner";
import { useQuery } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { QuotationPanel } from "../components/crm/record-sheet/quotation-panel";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root?.dataset.token || !root.dataset.session)
	throw new Error("Missing quotation memory session.");
const token = root.dataset.token;
const sessionId = root.dataset.session;
const language = root.dataset.language === "en" ? "en" : "zh";
const txt = (zh: string, en: string) => (language === "zh" ? zh : en);
let blockedNetwork = 0;
const originalFetch = window.fetch.bind(window);
window.fetch = Object.assign(
	(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const inputUrl = input instanceof Request ? input.url : String(input);
		const url = new URL(inputUrl, window.location.href);
		if (
			url.origin !== window.location.origin ||
			(!url.pathname.startsWith("/api/trpc") && url.pathname !== "/probe")
		) {
			blockedNetwork++;
			return Promise.reject(new Error("Quotation fixture blocks network."));
		}
		const headers = new Headers(
			input instanceof Request ? input.headers : undefined,
		);
		new Headers(init?.headers).forEach((value, key) => {
			headers.set(key, value);
		});
		headers.set("x-fixture-token", token);
		headers.set("x-fixture-session", sessionId);
		return originalFetch(input, { ...init, headers });
	},
	window.fetch,
);

function MemoryDebug() {
	const probe = useQuery({
		queryKey: ["quotation-memory", sessionId],
		queryFn: async () => {
			const response = await fetch("/probe");
			if (!response.ok) throw new Error("Quotation probe failed.");
			return response.json();
		},
		refetchInterval: 350,
	});
	return (
		<details open className="fixture-debug">
			<summary>
				{txt("内存请求及草稿记录", "Memory requests and drafts")}
			</summary>
			<pre data-testid="memory-probe">
				{JSON.stringify(
					{
						blockedNetwork,
						...(probe.data ?? {}),
						error: probe.error?.message ?? null,
					},
					null,
					2,
				)}
			</pre>
		</details>
	);
}

function Fixture() {
	const trpc = useTRPC();
	const inquiry = useQuery(
		trpc.deals.byId.queryOptions({ id: "quotation-memory-inquiry" }),
	);
	return (
		<main>
			<h1>
				{txt("实际报价邮件入口验收", "Actual quotation email verification")}
			</h1>
			<p>
				{txt(
					"点击实际报价行的发邮件按钮。此页面只使用内存数据，不连接数据库或邮件服务；发送、定时、上传及报价业务写入均拒绝。",
					"Click Email quote in the actual quotation row. Data is in memory; database and mail providers are disconnected. Sending, scheduling, uploads and quotation writes are blocked.",
				)}
			</p>
			<nav className="fixture-controls">
				{["success", "denied", "slow", "body-only"].map((scenario) => (
					<a key={scenario} href={`/?scenario=${scenario}&lang=${language}`}>
						{scenario}
					</a>
				))}
				<a
					href={`/?scenario=${root?.dataset.scenario ?? "success"}&lang=${language === "zh" ? "en" : "zh"}`}
				>
					中文 / English
				</a>
			</nav>
			{inquiry.error ? <p role="alert">{inquiry.error.message}</p> : null}
			{inquiry.data ? <QuotationPanel inquiry={inquiry.data} /> : null}
			<MemoryDebug />
		</main>
	);
}

createRoot(root).render(
	<LanguageProvider initialLanguage={language}>
		<TRPCReactProvider>
			<Fixture />
			<Toaster />
		</TRPCReactProvider>
	</LanguageProvider>,
);
