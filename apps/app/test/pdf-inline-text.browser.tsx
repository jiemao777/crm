import { defaultScanInk } from "../components/pdf-editor/source-objects";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
	InlineEditor,
	startInline,
	type InlineDraft,
} from "../components/pdf-editor/inline-text";

const scan = {
	kind: "scan",
	regionType: "line",
	imageId: "image",
	id: "line",
	page: 0,
	x: 40,
	y: 80,
	width: 140,
	height: 24,
	deletable: true,
} as const;
function Fixture() {
	const [draft, setDraft] = useState<InlineDraft | null>(null),
		[result, setResult] = useState(""),
		[notice, setNotice] = useState("");
	const real = {
		...scan,
		kind: "text",
		blockId: "block",
		text: new URLSearchParams(location.search).has("multiline")
			? "两行\n原文"
			: "原文",
		fontSize: 16,
		color: defaultScanInk,
		fallback: false,
		baseline: { x: 40, y: 100, angle: 0 },
	} as const;
	return (
		<>
			<button onClick={() => setDraft(startInline(real, real))}>
				真实文字
			</button>
			<button onClick={() => setDraft(startInline(scan, scan))}>
				扫描文字
			</button>
			<button>完成</button>
			{draft && (
				<InlineEditor
					draft={draft}
					size={{ width: 400, height: 600 }}
					ready={true}
					readLine={async () => {
						await new Promise((r) => setTimeout(r, 100));
						return new URLSearchParams(location.search).get("ocr");
					}}
					onFinish={(s, element) => {
						setResult(
							new URLSearchParams(location.search).has("style")
								? JSON.stringify(element)
								: s,
						);
						setDraft(null);
					}}
					onCancel={() => setDraft(null)}
					onNotice={setNotice}
				/>
			)}
			<output>{result}</output>
			<p role="status">{notice}</p>
		</>
	);
}
createRoot(document.querySelector("main")!).render(<Fixture />);
