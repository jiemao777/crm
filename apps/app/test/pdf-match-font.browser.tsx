import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PdfEditor } from "../components/pdf-editor/pdf-editor";
import { LanguageProvider } from "../lib/i18n";
async function json(path: string, body?: unknown) {
	const response = await fetch(
		path,
		body === undefined ? {} : { method: "POST", body: JSON.stringify(body) },
	);
	if (!response.ok) throw new Error(await response.text());
	return response.json();
}
createRoot(document.querySelector("main")!).render(
	<QueryClientProvider client={new QueryClient()}>
		<LanguageProvider initialLanguage="zh">
			<PdfEditor
				fileName="采购合同样本.pdf"
				pdfUrl="/sample"
				sourceKey="sample"
				onClose={() => {}}
				loadObjects={() => json("/objects")}
				readLine={(object) => json("/ocr", object)}
				loadPreview={(_, elements) => json("/preview", elements)}
				onSave={(edits) => json("/save", edits)}
			/>
		</LanguageProvider>
	</QueryClientProvider>,
);
