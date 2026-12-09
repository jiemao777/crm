import {
	mailDocumentText,
	plainMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import {
	MailEditor,
	type MailEditorHandle,
} from "@crm/ui/components/mail-editor";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

type Check = { name: string; passed: boolean; detail: string };

const root = document.getElementById("root");
if (!root?.dataset.token) throw new Error("Missing editor insert fixture.");
const token = root.dataset.token;

const labels = {
	body: "Mail body",
	bold: "Bold",
	italic: "Italic",
	underline: "Underline",
	bullets: "Bullet list",
	numbers: "Numbered list",
	link: "Link",
	linkUrl: "Link URL",
	apply: "Apply",
	cancel: "Cancel",
	table: "Table",
	image: "Image",
	undo: "Undo",
	redo: "Redo",
};

const nextFrame = () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function waitFor(condition: () => boolean, timeoutMs = 10000) {
	const started = performance.now();
	while (!condition()) {
		if (performance.now() - started > timeoutMs)
			throw new Error("Timed out waiting for the editor.");
		await nextFrame();
	}
}

function Fixture() {
	const editor = useRef<MailEditorHandle>(null);
	const [disabled, setDisabled] = useState(false);
	const [pasteFormat, setPasteFormat] = useState<"preserve" | "ask">(
		"preserve",
	);
	const pastedImages = useRef<File[]>([]);
	const notices = useRef<string[]>([]);
	const disabledRef = useRef(disabled);
	disabledRef.current = disabled;
	useEffect(() => {
		const checks: Check[] = [];
		const text = () =>
			mailDocumentText(editor.current?.document() ?? plainMailDocument(""));
		const insert = (value: string) =>
			editor.current?.insert(plainMailDocument(value).content);
		const record = (name: string, passed: boolean, detail: string) =>
			checks.push({ name, passed, detail });
		async function run() {
			await waitFor(() => Boolean(document.querySelector(".ProseMirror")));
			await waitFor(() => text().includes("初始正文"));

			editor.current?.setDisabled(true);
			insert("锁定时插入");
			record(
				"insert while the compose work lock holds the editor",
				text().includes("锁定时插入"),
				text(),
			);
			editor.current?.setDisabled(false);

			setDisabled(true);
			await waitFor(() => disabledRef.current);
			await nextFrame();
			insert("禁用属性时插入");
			record(
				"insert while the editor is disabled by prop",
				text().includes("禁用属性时插入"),
				text(),
			);
			const editable = document
				.querySelector(".ProseMirror")
				?.getAttribute("contenteditable");
			record(
				"a disabled editor stays read-only for the user after insertion",
				editable === "false",
				String(editable),
			);
			setDisabled(false);
			await waitFor(() => !disabledRef.current);
			await nextFrame();

			insert("客户名称");
			const final = text();
			record(
				"insert into an enabled editor keeps Simplified business text literal",
				final.includes("客户名称") && !final.includes("客戶名稱"),
				final,
			);
			record(
				"earlier content is preserved across insertions",
				["初始正文", "锁定时插入", "禁用属性时插入", "客户名称"].every((part) =>
					final.includes(part),
				),
				final,
			);
			editor.current?.insert([
				{
					type: "blockquote",
					content: [
						{
							type: "paragraph",
							content: [
								{ type: "image", attrs: { assetId: "quotedLogo", width: 150 } },
							],
						},
					],
				},
			]);
			const quoteImage = document.querySelector<HTMLImageElement>(
				'.ProseMirror blockquote img[data-mail-asset="quotedLogo"]',
			);
			await waitFor(() => Boolean(quoteImage?.naturalWidth));
			record(
				"the editor keeps the displayed width of a quoted image",
				quoteImage?.getAttribute("width") === "150" &&
					Math.round(quoteImage.getBoundingClientRect().width) === 150,
				String(quoteImage?.outerHTML),
			);

			const editableBody = document.querySelector<HTMLElement>(".ProseMirror");
			if (!editableBody || !editor.current)
				throw new Error("Missing editor body");
			const body = editableBody;
			editor.current.replace({
				type: "doc",
				content: [
					{
						type: "paragraph",
						attrs: { lineHeight: "2", textAlign: "center" },
						content: [
							{
								type: "text",
								text: "Source",
								marks: [
									{ type: "bold" },
									{ type: "textStyle", attrs: { backgroundColor: "#FFF2A8" } },
								],
							},
						],
					},
					{
						type: "paragraph",
						content: [
							{
								type: "text",
								text: "Target",
								marks: [
									{ type: "italic" },
									{
										type: "link",
										attrs: { href: "https://example.test/target" },
									},
								],
							},
						],
					},
				],
			});
			const [source, target] = editableBody.querySelectorAll("p");
			if (!source || !target)
				throw new Error("Missing formatting fixture paragraphs");
			record(
				"editor reopens saved alignment, spacing and highlight",
				source.style.textAlign === "center" &&
					source.style.lineHeight === "2" &&
					Boolean(source.querySelector('span[style*="background-color"]')),
				source.outerHTML,
			);
			editableBody.focus();
			function selectContent(element: Element) {
				const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
				const node = walker.nextNode();
				if (!node?.textContent) throw new Error("Missing selection text");
				window
					.getSelection()
					?.setBaseAndExtent(node, 0, node, node.textContent.length);
				document.dispatchEvent(new Event("selectionchange"));
			}
			selectContent(source);
			await nextFrame();
			await nextFrame();
			const painter = document.querySelector<HTMLButtonElement>(
				'button[aria-label="Format painter"]',
			);
			if (!painter) throw new Error("Missing format painter button");
			painter.click();
			await waitFor(() => painter.getAttribute("aria-pressed") === "true");
			selectContent(target);
			await nextFrame();
			await nextFrame();
			editableBody.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
			await waitFor(() => painter.getAttribute("aria-pressed") === "false");
			const paintedDocument = editor.current.document();
			const rendered = renderMailDocument(paintedDocument);
			record(
				"format painter copies style and preserves the target URL",
				JSON.stringify(paintedDocument.content[1]?.attrs) ===
					JSON.stringify({ textAlign: "center", lineHeight: "2" }) &&
					rendered.html.includes("<strong>Target</strong>") &&
					rendered.html.includes('href="https://example.test/target"') &&
					!rendered.html.includes("<em>Target</em>") &&
					rendered.html.match(/background-color:#FFF2A8/g)?.length === 2,
				rendered.html,
			);
			const sourceBounds = source.getBoundingClientRect();
			editor.current.positionImageDrop(
				sourceBounds.x + 1,
				sourceBounds.y + sourceBounds.height / 2,
			);
			editor.current.setDisabled(true);
			editor.current.image("dropFixture", "Dropped image");
			const dropped = editor.current.document();
			record(
				"dropped image inserts at the picked paragraph without replacing selected text",
				dropped.content[0]?.content?.some(
					(node) => node.attrs?.assetId === "dropFixture",
				) === true &&
					text().includes("Source") &&
					text().includes("Target"),
				JSON.stringify(dropped),
			);

			editor.current.setDisabled(false);
			await nextFrame();
			await nextFrame();
			function selectEnd() {
				const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
				let last: Text | null = null;
				while (walker.nextNode()) last = walker.currentNode as Text;
				const range = document.createRange();
				if (last) range.setStart(last, last.textContent?.length ?? 0);
				else range.selectNodeContents(body);
				range.collapse(true);
				const selection = window.getSelection();
				selection?.removeAllRanges();
				selection?.addRange(range);
				body.focus();
				document.dispatchEvent(new Event("selectionchange"));
			}
			function pasteClipboard({
				text: plain,
				html,
				files,
			}: {
				text?: string;
				html?: string;
				files?: File[];
			}) {
				const transfer = new DataTransfer();
				if (plain !== undefined) transfer.setData("text/plain", plain);
				if (html !== undefined) transfer.setData("text/html", html);
				for (const file of files ?? []) transfer.items.add(file);
				return body.dispatchEvent(
					new ClipboardEvent("paste", {
						clipboardData: transfer,
						bubbles: true,
						cancelable: true,
					}),
				);
			}
			const imageFile = (name: string) =>
				new File([Uint8Array.from([137, 80, 78, 71])], name, {
					type: "image/png",
					lastModified: 1,
				});
			async function settle() {
				await nextFrame();
				await nextFrame();
			}

			selectEnd();
			await settle();
			const noticesBeforeImage = notices.current.length;
			pasteClipboard({
				text: "粘贴图片时不应保留这段文字",
				html: '<p>粘贴图片时不应保留这段文字<img src="https://example.test/clipboard.png"></p>',
				files: [imageFile("screenshot.png")],
			});
			await waitFor(() => pastedImages.current.length === 1);
			const pastedDocument = editor.current.document();
			record(
				"clipboard image files are handed to the upload callback and inserted at the caret",
				pastedImages.current[0]?.name === "screenshot.png" &&
					JSON.stringify(pastedDocument).includes("pasted-screenshot") &&
					!text().includes("粘贴图片时不应保留这段文字") &&
					notices.current.length === noticesBeforeImage,
				JSON.stringify({
					files: pastedImages.current.map((file) => file.name),
					document: pastedDocument,
					notices: notices.current,
				}),
			);

			selectEnd();
			await settle();
			pasteClipboard({ text: "纯文本粘贴" });
			await waitFor(() => text().includes("纯文本粘贴"));
			record(
				"plain clipboard text still pastes at the caret with preserve formatting",
				text().includes("纯文本粘贴"),
				text(),
			);

			selectEnd();
			await settle();
			pasteClipboard({
				text: "富文本粘贴 安全链接",
				html: '<p><strong>富文本粘贴</strong> <a href="https://example.test/rich">安全链接</a></p>',
			});
			await waitFor(() => text().includes("富文本粘贴"));
			const richDocument = JSON.stringify(editor.current.document());
			record(
				"rich clipboard HTML keeps supported marks and links",
				richDocument.includes('"type":"bold"') &&
					richDocument.includes('"href":"https://example.test/rich"'),
				richDocument,
			);

			const noticesBeforeWebImage = notices.current.length;
			selectEnd();
			await settle();
			pasteClipboard({
				text: "网页图片",
				html: '<p>网页图片<img src="https://example.test/web-image.png" alt="web"></p>',
			});
			await waitFor(() => notices.current.length > noticesBeforeWebImage);
			record(
				"webpage HTML images without clipboard files keep the safe notice and are stripped",
				notices.current.length > noticesBeforeWebImage &&
					!JSON.stringify(editor.current.document()).includes("web-image"),
				JSON.stringify({
					document: editor.current.document(),
					notices: notices.current,
				}),
			);

			setPasteFormat("ask");
			await settle();
			selectEnd();
			pasteClipboard({
				text: "询问粘贴",
				html: "<p><em>询问粘贴</em></p>",
			});
			await waitFor(() =>
				Boolean(
					[...document.querySelectorAll('[role="dialog"]')].some((dialog) =>
						dialog.textContent?.includes("Paste formatting"),
					),
				),
			);
			const keepFormatting = [
				...document.querySelectorAll<HTMLButtonElement>(
					'[role="dialog"] button',
				),
			].find((button) => button.textContent?.trim() === "Keep formatting");
			if (!keepFormatting) throw new Error("Missing preserve paste choice.");
			keepFormatting.click();
			await waitFor(() => text().includes("询问粘贴"));
			record(
				"the ask paste choice still keeps rich clipboard HTML",
				text().includes("询问粘贴"),
				text(),
			);

			const pastedBeforeAskImage = pastedImages.current.length;
			selectEnd();
			await settle();
			pasteClipboard({ files: [imageFile("ask-paste.png")] });
			await waitFor(() => pastedImages.current.length > pastedBeforeAskImage);
			record(
				"clipboard image files bypass the ask paste dialog",
				document.querySelector('[role="dialog"]') === null &&
					JSON.stringify(editor.current.document()).includes(
						"pasted-ask-paste",
					),
				JSON.stringify({
					files: pastedImages.current.map((file) => file.name),
					document: editor.current.document(),
				}),
			);
		}
		run()
			.catch((error: unknown) =>
				record(
					"fixture completed",
					false,
					error instanceof Error ? error.message : String(error),
				),
			)
			.finally(() =>
				fetch("/result", {
					method: "POST",
					headers: {
						"content-type": "application/json",
						"x-fixture-token": token,
					},
					body: JSON.stringify({ checks }),
				}),
			);
	}, []);
	return (
		<MailEditor
			ref={editor}
			initialContent={plainMailDocument("初始正文")}
			imageUrl={() =>
				"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
			}
			disabled={disabled}
			pasteFormat={pasteFormat}
			onChange={() => undefined}
			onInvalid={() => undefined}
			onNotice={(notice) => notices.current.push(notice)}
			onPasteImages={(files) => {
				pastedImages.current = [...pastedImages.current, ...files];
				for (const file of files)
					editor.current?.image(
						`pasted-${file.name
							.replace(/\.[^.]+$/, "")
							.replace(/[^a-zA-Z0-9_-]/g, "-")}`,
						file.name,
					);
			}}
			labels={labels}
		/>
	);
}

createRoot(root).render(<Fixture />);
