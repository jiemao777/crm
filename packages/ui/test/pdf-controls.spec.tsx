import { expect, test } from "bun:test";
import { FileDropZone } from "@crm/ui/components/file-drop-zone";
import { PageThumbnail } from "@crm/ui/components/page-thumbnails";
import { renderToStaticMarkup } from "react-dom/server";

test("the drop zone exposes one keyboard button and a hidden multiple-file picker", () => {
	const html = renderToStaticMarkup(
		<FileDropZone
			accept=".pdf"
			label="选择文件"
			dropLabel="松开即可上传"
			hint="每个 PDF 最大 100 MB"
			disabled={false}
			onFiles={() => {}}
		/>,
	);
	expect(html).toMatch(/<button[^>]+type="button"[^>]+aria-label="选择文件"/);
	expect(html).toMatch(/<input[^>]+multiple=""[^>]+hidden=""/);
	const hint = html.match(/aria-describedby="([^"]+)"/)?.[1];
	expect(html).toContain(`id="${hint}"`);
	expect(html).toContain("每个 PDF 最大 100 MB");
});

test("only the current thumbnail is announced as the current page and the caption follows its preview", () => {
	for (const current of [true, false]) {
		const html = renderToStaticMarkup(
			<PageThumbnail label="第 2 页" width={96} height={72} current={current}>
				<canvas />
			</PageThumbnail>,
		);
		expect(html.includes('aria-current="page"')).toBe(current);
		expect(html).toMatch(/<canvas><\/canvas>.*<span>第 2 页<\/span>/);
	}
});
