import {
	type MailDocument,
	plainMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import { MAIL_PASTE_FORMATS } from "@crm/db/mail-preferences";
import { Button } from "@crm/ui/components/button";
import {
	MailEditor,
	type MailEditorHandle,
} from "@crm/ui/components/mail-editor";
import { Toaster } from "@crm/ui/components/sonner";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ComposeDialog } from "../app/(app)/[slug]/mail/compose-dialog";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root?.dataset.token || !root.dataset.session)
	throw new Error("Missing memory fixture session");
const language = root.dataset.language === "en" ? "en" : "zh";
const pasteFormat =
	MAIL_PASTE_FORMATS.find((item) => item === root.dataset.paste) ?? "preserve";
const txt = (zh: string, en: string) => (language === "zh" ? zh : en);
const token = root.dataset.token;
const sessionId = root.dataset.session;
let blockedNetwork = 0;
const originalFetch = window.fetch.bind(window);
window.fetch = Object.assign(
	(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const inputUrl = input instanceof Request ? input.url : String(input);
		const url = new URL(inputUrl, window.location.href);
		if (
			url.origin !== window.location.origin ||
			(!url.pathname.startsWith("/api/trpc") &&
				url.pathname !== "/probe" &&
				url.pathname !== "/shutdown")
		) {
			blockedNetwork++;
			return Promise.reject(
				new Error("Memory fixture blocks external requests."),
			);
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

const htmlExample =
	'<p><strong>Format sample bold</strong> <span style="color:#CC0000">red text</span> <a href="https://example.test/reference">safe reference</a></p><ul><li>List first</li><li>List second</li></ul>';
const plainExample =
	"Format sample bold red text safe reference\nList first\nList second";
const imageExample = `${htmlExample}<p>Clipboard image omitted<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=" alt="Clipboard pixel"></p>`;

function ClipboardControls() {
	const [status, setStatus] = useState("");
	async function copy(withImage: boolean) {
		try {
			await navigator.clipboard.write([
				new ClipboardItem({
					"text/html": new Blob([withImage ? imageExample : htmlExample], {
						type: "text/html",
					}),
					"text/plain": new Blob(
						[
							withImage
								? `${plainExample}\nClipboard image omitted`
								: plainExample,
						],
						{ type: "text/plain" },
					),
				}),
			]);
			setStatus(
				txt(
					"已复制，请点击实际编辑器并按 Ctrl+V",
					"Copied. Click the actual editor and press Ctrl+V.",
				),
			);
		} catch (error) {
			setStatus(error instanceof Error ? error.message : String(error));
		}
	}
	return (
		<>
			<div className="fixture-controls">
				<Button type="button" onClick={() => void copy(false)}>
					{txt("复制格式示例", "Copy formatted sample")}
				</Button>
				<Button type="button" variant="outline" onClick={() => void copy(true)}>
					{txt("复制含图片示例", "Copy sample with image")}
				</Button>
			</div>
			<p role="status">{status}</p>
		</>
	);
}

function MemoryDebug() {
	const probe = useQuery({
		queryKey: ["fixture-probe", sessionId],
		queryFn: async () => {
			const response = await fetch("/probe");
			if (!response.ok) throw new Error("Memory probe failed.");
			return response.json();
		},
		refetchInterval: 500,
	});
	return (
		<details className="fixture-debug" open>
			<summary>
				{txt("内存 API 保存与阻断记录", "Memory API saves and blocked actions")}
			</summary>
			<Button
				type="button"
				size="sm"
				variant="outline"
				onClick={() => void probe.refetch()}
			>
				{txt("刷新保存记录", "Refresh saved records")}
			</Button>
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

function ComposeFixture() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [opened, setOpened] = useState<{
		id: string;
		generation: number;
	} | null>(null);
	const [generation, setGeneration] = useState(0);
	const [openingError, setOpeningError] = useState("");
	const draft = useQuery({
		...trpc.google.draft.queryOptions({
			draftId: opened?.id ?? "compose-defaults-new",
		}),
		enabled: opened !== null,
	});
	async function open(kind: "new" | "old") {
		try {
			setOpeningError("");
			const id = `compose-defaults-${kind}`;
			await client.fetchQuery({
				...trpc.google.draft.queryOptions({ draftId: id }),
				staleTime: 0,
			});
			setGeneration((current) => current + 1);
			setOpened({ id, generation: generation + 1 });
		} catch (error) {
			setOpeningError(error instanceof Error ? error.message : String(error));
		}
	}
	return (
		<>
			<div className="fixture-controls">
				<Button
					type="button"
					disabled={opened !== null}
					onClick={() => void open("new")}
				>
					{txt(
						"打开已保存默认值的新草稿",
						"Open saved new draft with defaults",
					)}
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={opened !== null}
					onClick={() => void open("old")}
				>
					{txt("打开原有空 CC/BCC 草稿", "Open old draft with empty CC/BCC")}
				</Button>
			</div>
			<p>
				{txt(
					"新草稿已有 CC/BCC 和追踪默认值。旧草稿保持空 CC/BCC 及关闭追踪。发送运行开关关闭，所有发信、定时及上传调用均被内存接口拒绝。",
					"The new draft already has CC/BCC and tracking defaults. The old draft retains empty CC/BCC and tracking off. Sending is disabled; the memory API rejects every send, schedule and upload.",
				)}
			</p>
			{openingError || draft.error ? (
				<p role="alert">{openingError || draft.error?.message}</p>
			) : null}
			{opened && draft.data?.id === opened.id ? (
				<ComposeDialog
					key={`${opened.id}-${opened.generation}`}
					inline={root?.dataset.layout !== "dialog"}
					initial={{
						...draft.data,
						draftId: draft.data.id,
						threadId: draft.data.threadId ?? undefined,
						inReplyTo: draft.data.inReplyTo ?? undefined,
						references: draft.data.references ?? undefined,
					}}
					onOpenChange={(open) => {
						if (!open) setOpened(null);
					}}
					onSent={() => {
						throw new Error("Memory fixture must never report a send.");
					}}
				/>
			) : null}
		</>
	);
}

function EditorFixture() {
	const initial = plainMailDocument("Existing editor body");
	const editor = useRef<MailEditorHandle>(null);
	const timer = useRef<number | null>(null);
	const [generation, setGeneration] = useState(0);
	const [disabled, setDisabled] = useState(false);
	const [locked, setLocked] = useState(false);
	const [document, setDocument] = useState<MailDocument>(initial);
	const [snapshot, setSnapshot] = useState<MailDocument | null>(null);
	const [invalid, setInvalid] = useState<string | null>(null);
	const [notices, setNotices] = useState<string[]>([]);
	const [lateState, setLateState] = useState("idle");
	useMountEffect(() => () => {
		if (timer.current !== null) window.clearTimeout(timer.current);
	});
	function delayed(action: "replace" | "lock") {
		if (timer.current !== null) window.clearTimeout(timer.current);
		setLateState(`armed-${action}`);
		timer.current = window.setTimeout(() => {
			timer.current = null;
			if (action === "replace")
				editor.current?.replace(
					plainMailDocument("Body changed after paste confirmation opened"),
				);
			else {
				editor.current?.setDisabled(true);
				setLocked(true);
			}
			setLateState(`completed-${action}`);
		}, 8000);
	}
	return (
		<>
			<div className="fixture-controls">
				<Button
					type="button"
					variant="outline"
					onClick={() => {
						if (timer.current !== null) window.clearTimeout(timer.current);
						timer.current = null;
						setDisabled(false);
						setLocked(false);
						setDocument(initial);
						setSnapshot(null);
						setInvalid(null);
						setNotices([]);
						setLateState("idle");
						setGeneration((current) => current + 1);
					}}
				>
					{txt("重置编辑器", "Reset editor")}
				</Button>
				<Button
					type="button"
					variant="outline"
					onClick={() => setDisabled((current) => !current)}
				>
					{txt("切换只读", "Toggle read-only")}
				</Button>
				<Button
					type="button"
					variant="outline"
					onClick={() => {
						editor.current?.setDisabled(!locked);
						setLocked((current) => !current);
					}}
				>
					{txt("切换临时锁定", "Toggle temporary lock")}
				</Button>
				<Button
					type="button"
					variant="outline"
					onClick={() => delayed("replace")}
				>
					{txt("8 秒后替换正文", "Replace body after 8 seconds")}
				</Button>
				<Button type="button" variant="outline" onClick={() => delayed("lock")}>
					{txt("8 秒后临时锁定", "Lock after 8 seconds")}
				</Button>
				<Button
					type="button"
					variant="outline"
					onClick={() => setSnapshot(editor.current?.document() ?? null)}
				>
					{txt("读取当前正文快照", "Read current document snapshot")}
				</Button>
			</div>
			<p>
				{txt(
					"迟到确认：先复制格式示例，再点击 8 秒后替换正文，立刻在编辑器 Ctrl+V；等待正文被替换后才选择保留格式或纯文本。",
					"Stale confirmation: copy the sample, arm replacement, then immediately Ctrl+V in the editor. Wait for the body replacement before confirming preserve or plain text.",
				)}
			</p>
			<div className="fixture-editor">
				<MailEditor
					key={generation}
					ref={editor}
					initialContent={initial}
					pasteFormat={pasteFormat}
					disabled={disabled}
					defaultFormatting={{
						fontFamily: "Calibri",
						fontSize: 16,
						color: "#000000",
					}}
					imageUrl={() => ""}
					onChange={setDocument}
					onInvalid={setInvalid}
					onNotice={(notice) => setNotices((current) => [...current, notice])}
					labels={{
						body: txt("邮件正文", "Mail body"),
						bold: txt("加粗", "Bold"),
						italic: txt("斜体", "Italic"),
						underline: txt("下划线", "Underline"),
						bullets: txt("项目列表", "Bullet list"),
						numbers: txt("编号列表", "Numbered list"),
						link: txt("链接", "Link"),
						linkUrl: txt("链接地址", "Link URL"),
						apply: txt("应用", "Apply"),
						cancel: txt("取消", "Cancel"),
						table: txt("表格", "Table"),
						image: txt("图片", "Image"),
						undo: txt("撤销", "Undo"),
						redo: txt("重做", "Redo"),
						fontFamily: txt("字体", "Font family"),
						fontSize: txt("字号", "Font size"),
						fontColor: txt("文字颜色", "Text color"),
						clearFormatting: txt("清除格式", "Clear formatting"),
						pasteTitle: txt("粘贴格式", "Paste formatting"),
						pastePreserve: txt("保留格式", "Keep formatting"),
						pastePlain: txt("粘贴为纯文本", "Paste as plain text"),
						pasteStale: txt(
							"正文或光标已改变，请重新粘贴",
							"The body or cursor changed. Paste again.",
						),
					}}
				/>
			</div>
			<pre className="fixture-debug" data-testid="editor-probe">
				{JSON.stringify(
					{
						pasteFormat,
						disabled,
						locked,
						lateState,
						invalid,
						notices,
						document,
						html: renderMailDocument(document).html,
						snapshot,
					},
					null,
					2,
				)}
			</pre>
		</>
	);
}

function Fixture() {
	return (
		<main>
			<h1>
				{txt(
					"写信默认值与原生粘贴验收",
					"Compose defaults and native paste verification",
				)}
			</h1>
			<p>
				{txt("当前粘贴方式", "Current paste format")}: {pasteFormat}
			</p>
			<nav className="fixture-controls">
				{MAIL_PASTE_FORMATS.map((format) => (
					<a
						key={format}
						href={`${root?.dataset.page === "editor" ? "/editor" : "/"}?paste=${format}&lang=${language}`}
					>
						{format}
					</a>
				))}
				<a
					href={`${root?.dataset.page === "editor" ? "/" : "/editor"}?paste=${pasteFormat}&lang=${language}`}
				>
					{txt("切换写信 / 独立编辑器", "Switch compose / standalone editor")}
				</a>
				<a
					href={`${window.location.pathname}?paste=${pasteFormat}&lang=${language === "zh" ? "en" : "zh"}`}
				>
					中文 / English
				</a>
			</nav>
			<ClipboardControls />
			{root?.dataset.page === "editor" ? <EditorFixture /> : <ComposeFixture />}
			<MemoryDebug />
		</main>
	);
}

const router = {
	back: () => history.back(),
	forward: () => history.forward(),
	refresh: () => {},
	push: (url: string) => history.pushState(null, "", url),
	replace: (url: string) => history.replaceState(null, "", url),
	prefetch: async () => {},
	hmrRefresh: () => {},
};

createRoot(root).render(
	<AppRouterContext.Provider value={router}>
		<LanguageProvider initialLanguage={language}>
			<TRPCReactProvider>
				<Fixture />
				<Toaster />
			</TRPCReactProvider>
		</LanguageProvider>
	</AppRouterContext.Provider>,
);
