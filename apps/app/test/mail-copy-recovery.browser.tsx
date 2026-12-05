import { Toaster } from "@crm/ui/components/sonner";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ComposeDialog } from "../app/(app)/[slug]/mail/compose-dialog";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root?.dataset.token || !root.dataset.session || !root.dataset.draft)
	throw new Error("Missing copy recovery fixture.");
const token = root.dataset.token;
const sessionId = root.dataset.session;
const draftId = root.dataset.draft;
const language = root.dataset.language === "en" ? "en" : "zh";
const nativeClipboard = root.dataset.nativeClipboard === "true";
const copies: { text: string; outcome: string }[] = [];
const simulatedClipboard = {
	async writeText(text: string) {
		const failed = copies.length < 2;
		copies.push({ text, outcome: failed ? "rejected" : "resolved" });
		if (failed) throw new DOMException("Simulated denial", "NotAllowedError");
	},
};
if (!nativeClipboard)
	Object.defineProperty(navigator, "clipboard", {
		configurable: false,
		value: simulatedClipboard,
	});
let blockedNetwork = 0;
const originalFetch = window.fetch.bind(window);
window.fetch = Object.assign(
	(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const url = new URL(
			input instanceof Request ? input.url : String(input),
			window.location.href,
		);
		if (
			url.origin !== window.location.origin ||
			(!url.pathname.startsWith("/api/trpc") && url.pathname !== "/probe")
		) {
			blockedNetwork++;
			return Promise.reject(new Error("Recovery fixture blocks network."));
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

function Fixture() {
	const trpc = useTRPC();
	const [open, setOpen] = useState(false);
	const draft = useQuery(trpc.google.draft.queryOptions({ draftId }));
	const probe = useQuery({
		queryKey: ["copy-recovery", sessionId],
		queryFn: async () => {
			const response = await fetch("/probe");
			if (!response.ok) throw new Error("Recovery probe failed.");
			return {
				...(await response.json()),
				copies: [...copies],
				blockedNetwork,
				simulatedClipboard: !nativeClipboard,
			};
		},
		refetchInterval: 300,
		refetchIntervalInBackground: true,
	});
	return (
		<main>
			<h1>{nativeClipboard ? "本地原生剪贴板验收" : "本地复制失败恢复验收"}</h1>
			<p>
				{nativeClipboard
					? "使用已授权的原生剪贴板，覆盖无敏感测试草稿；不读取原有内容。数据仅在内存，真实发信关闭。"
					: "模拟接口前两次拒绝、第三次成功；不调用系统剪贴板。数据仅在内存，真实发信关闭。"}
			</p>
			{nativeClipboard ? (
				<label>
					新复制测试内容粘贴验收
					<textarea aria-label="新复制测试内容粘贴验收" />
				</label>
			) : null}
			<button
				type="button"
				disabled={!draft.data}
				onClick={() => setOpen(true)}
			>
				打开测试写信窗口
			</button>
			<pre data-testid="recovery-probe">
				{JSON.stringify(probe.data ?? {}, null, 2)}
			</pre>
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
