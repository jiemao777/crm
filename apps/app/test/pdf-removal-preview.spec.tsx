import { expect, test } from "bun:test";
import type { PdfRemoval } from "@crm/db/pdf-tools-contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PDFPageProxy } from "pdfjs-dist";
import { renderToStaticMarkup } from "react-dom/server";
import { ImageFrames } from "../components/pdf-editor/document-frames";
import { PdfEditor } from "../components/pdf-editor/pdf-editor";
import {
	useRemovalPreview,
	type PreviewSource,
} from "../components/pdf-editor/removal-preview";
import { PageCanvas } from "../components/pdf-editor/pdf-pages";
import {
	editorReducer,
	editorState,
} from "../components/pdf-editor/editor-state";
import { LanguageProvider } from "../lib/i18n";

function Preview({ source }: { source: PreviewSource }) {
	const preview = useRemovalPreview(source, 0);
	return (
		<PageCanvas
			page={{ rotate: 0 } as PDFPageProxy}
			scale={1}
			label="第 1 页"
			previewUrl={preview.url}
		/>
	);
}

test("pending removal shows the edited bitmap and recovery item; undo restores the original frame and page", () => {
	const image = {
		imageId: "ad",
		x: 300,
		y: 740,
		width: 48,
		height: 20,
		deletable: true,
		coversPage: false,
		fingerprint: "ad",
	};
	const edit: PdfRemoval = {
		...image,
		kind: "removeImage",
		id: "remove",
		page: 0,
	};
	const edited = editorReducer(editorState([]), { type: "add", element: edit });
	for (const state of [edited, editorReducer(edited, { type: "undo" })]) {
		const client = new QueryClient();
		const pending = state.elements.length > 0;
		const url = "data:image/png;base64,aW1hZ2U=";
		const queryKey = ["pdf-removal-preview", "source", 0, [edit]];
		client.setQueryData(queryKey, { url, ids: [edit.id] });
		const html = renderToStaticMarkup(
			<QueryClientProvider client={client}>
				<LanguageProvider initialLanguage="zh">
					<PdfEditor
						fileName="样本"
						pdfUrl="/sample.pdf"
						sourceKey="source"
						initialElements={state.elements}
						loadPreview={async () => url}
						onClose={() => {}}
						onSave={() => {}}
					/>
					<ImageFrames
						images={[image]}
						elements={state.elements}
						busy={false}
						onPick={() => {}}
					/>
					<Preview
						source={{
							sourceKey: "source",
							load: async () => url,
							pages: pending ? new Map([[0, [edit]]]) : new Map(),
						}}
					/>
				</LanguageProvider>
			</QueryClientProvider>,
		);
		expect(html.includes("已删除 1 项")).toBe(pending);
		expect(html.includes('aria-label="恢复"')).toBe(pending);
		expect(html.includes('aria-label="图片 1"')).toBe(!pending);
		expect(html.includes('<img src="' + url)).toBe(pending);
		expect(html.includes('<canvas aria-hidden="true"')).toBe(pending);
		expect(html).not.toContain("将删除");
		client.clear();
	}
});

test("an unavailable renderer keeps edits recoverable and reports the original-page fallback", () => {
	const edit: PdfRemoval = {
		kind: "removeText",
		page: 0,
		blockId: "block",
		id: "edit",
		x: 1,
		y: 2,
		width: 20,
		height: 10,
	};
	const client = new QueryClient();
	client.setQueryData(
		["pdf-objects", "source", 0],
		[{ kind: "text", blockId: "block", text: "应收账款明细" }],
	);
	const html = renderToStaticMarkup(
		<QueryClientProvider client={client}>
			<LanguageProvider initialLanguage="zh">
				<PdfEditor
					fileName="样本"
					pdfUrl="/sample.pdf"
					sourceKey="source"
					initialElements={[edit]}
					onClose={() => {}}
					onSave={() => {}}
				/>
			</LanguageProvider>
		</QueryClientProvider>,
	);
	expect(html).toContain("预览暂不可用，保存后生效");
	expect(html).toContain("应收账款明细");
	expect(html).toContain('aria-label="恢复"');
	client.clear();
});
