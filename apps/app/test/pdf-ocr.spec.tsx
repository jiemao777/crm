import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { OcrAction } from "../components/pdf-editor/ocr-action";
import { pdfToolErrorMessage } from "../components/pdf-editor/pdf-tool-errors";

test("the PDF toolbox shows OCR only when the agent capability is available", () => {
	const render = (available: boolean) =>
		renderToStaticMarkup(
			<OcrAction available={available} onOpen={() => {}} label="文字识别" />,
		);
	expect(render(false)).toBe("");
	expect(render(true)).toContain("文字识别");
	expect(pdfToolErrorMessage("OCR_INVALID_RESULT")).toContain("坐标");
});
