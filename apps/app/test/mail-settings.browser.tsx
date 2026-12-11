import {
	type MailDocument,
	plainMailDocument,
	readMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import { Button } from "@crm/ui/components/button";
import { FieldGroup } from "@crm/ui/components/field";
import {
	MailEditor,
	type MailEditorHandle,
} from "@crm/ui/components/mail-editor";
import { SettingsContent } from "@crm/ui/components/settings-workspace";
import { Toaster } from "@crm/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { MailSettings } from "../app/(app)/[slug]/settings/mail/mail-settings";
import { QuickTextPicker } from "../app/(app)/[slug]/settings/mail/quick-text-picker";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
const requested = root.dataset.language;
const language =
	requested === "en" || requested === "zh-Hant" ? requested : "zh";
const txt = (zh: string, en: string) => (language === "en" ? en : zh);
const originals: Record<string, MailDocument> = {
	empty: plainMailDocument(""),
	existing: plainMailDocument("Existing unformatted draft"),
	quoted: readMailDocument({
		type: "doc",
		content: [
			...plainMailDocument("").content,
			{
				type: "signature",
				attrs: { key: "fixture-signature" },
				content: plainMailDocument("Frozen signature").content,
			},
			{
				type: "blockquote",
				content: plainMailDocument("Original quoted message").content,
			},
		],
	}),
};

function EditorFixture() {
	const [scenario, setScenario] = useState("empty");
	const [disabled, setDisabled] = useState(false);
	const [document, setDocument] = useState<MailDocument>(
		originals.empty ?? plainMailDocument(""),
	);
	const [snapshot, setSnapshot] = useState("");
	const [invalid, setInvalid] = useState<string | null>(null);
	const editorRef = useRef<MailEditorHandle>(null);
	return (
		<FieldGroup>
			<div>
				{Object.keys(originals).map((key) => (
					<Button
						key={key}
						type="button"
						onClick={() => {
							setScenario(key);
							setDocument(originals[key] ?? plainMailDocument(""));
							setSnapshot("");
							setDisabled(false);
						}}
					>
						{key}
					</Button>
				))}
				<Button
					type="button"
					onClick={() => setDisabled((current) => !current)}
				>
					{txt("切换只读", "Toggle read-only")}
				</Button>
				<Button
					type="button"
					onClick={() =>
						setSnapshot(JSON.stringify(editorRef.current?.document()))
					}
				>
					{txt("读取保存正文", "Read saved document")}
				</Button>
			</div>
			<QuickTextPicker
				mailboxAccountId="fixture-primary"
				disabled={disabled}
				onInsert={(text) =>
					editorRef.current?.insert(plainMailDocument(text).content)
				}
			/>
			<MailEditor
				key={scenario}
				ref={editorRef}
				initialContent={originals[scenario] ?? plainMailDocument("")}
				imageUrl={() => ""}
				disabled={disabled}
				defaultFormatting={{
					fontFamily: "Calibri",
					fontSize: 16,
					color: "#000000",
				}}
				onChange={setDocument}
				onInvalid={setInvalid}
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
					alignLeft: txt("左对齐", "Align left"),
					alignCenter: txt("居中对齐", "Align center"),
					alignRight: txt("右对齐", "Align right"),
					alignJustify: txt("两端对齐", "Justify"),
					clearFormatting: txt("清除格式", "Clear formatting"),
				}}
			/>
			<output hidden data-testid="editor-document">
				{JSON.stringify(document)}
			</output>
			<output hidden data-testid="editor-html">
				{renderMailDocument(document).html}
			</output>
			<output hidden data-testid="editor-snapshot">
				{snapshot}
			</output>
			<output hidden data-testid="editor-invalid">
				{invalid ?? ""}
			</output>
			<output hidden data-testid="editor-disabled">
				{String(disabled)}
			</output>
		</FieldGroup>
	);
}

function SettingsFixture() {
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	const [refreshing, setRefreshing] = useState(false);
	async function refresh() {
		setRefreshing(true);
		try {
			await queryClient.invalidateQueries({
				queryKey: trpc.access.me.pathKey(),
			});
			await queryClient.invalidateQueries({
				queryKey: trpc.mailSettings.pathKey(),
			});
		} finally {
			setRefreshing(false);
		}
	}
	return (
		<FieldGroup>
			<Button
				variant="outline"
				disabled={refreshing}
				onClick={() => void refresh()}
			>
				{txt("刷新夹具查询", "Refresh fixture queries")}
			</Button>
			<SettingsContent width="wide">
				<MailSettings />
			</SettingsContent>
		</FieldGroup>
	);
}

createRoot(root).render(
	<LanguageProvider initialLanguage={language}>
		<TRPCReactProvider>
			{root.dataset.page === "editor" ? <EditorFixture /> : <SettingsFixture />}
			<Toaster />
		</TRPCReactProvider>
	</LanguageProvider>,
);
