import { expect, test } from "bun:test";
import { FileDropZone } from "@crm/ui/components/file-drop-zone";
import { PageThumbnail } from "@crm/ui/components/page-thumbnails";
import { PdfFieldFrame } from "@crm/ui/components/pdf-field-frame";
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

test("objectFrame renders a clean frame without visible labels and adds non-color handles and check badge when selected", () => {
	const box = { x: 324, y: 742, width: 271, height: 100 };
	const idle = renderToStaticMarkup(
		<PdfFieldFrame
			objectFrame
			box={box}
			aria-label="原图"
			aria-pressed={false}
			title="原图"
		>
			原图
		</PdfFieldFrame>,
	);
	expect(idle).toContain('aria-label="原图"');
	expect(idle).toContain('title="原图"');
	expect(idle.replace(/<[^>]+>/g, "")).toBe("");
	expect(idle).not.toContain("focus-visible:z-10");
	expect(idle).not.toContain('data-selected-handle="true"');
	expect(idle).not.toContain('data-selected-badge="true"');

	const selected = renderToStaticMarkup(
		<PdfFieldFrame
			objectFrame
			box={box}
			aria-label="原图"
			aria-pressed={true}
			title="原图"
		/>,
	);
	expect(selected).toContain("aria-pressed:border-2");
	expect(selected).toContain("aria-pressed:border-solid");
	expect(selected.match(/data-selected-handle="true"/g)).toHaveLength(4);
	expect(selected.match(/data-selected-badge="true"/g)).toHaveLength(1);

	const handle = renderToStaticMarkup(
		<PdfFieldFrame
			resizeHandle
			box={{ x: 583, y: 830, width: 12, height: 12 }}
			aria-label="调整图片大小"
		>
			↘
		</PdfFieldFrame>,
	);
	expect(handle).toContain("z-10");
	expect(handle).toContain('aria-label="调整图片大小"');
	expect(handle).toContain("↘");

	const imageMode = renderToStaticMarkup(
		<PdfFieldFrame box={box} aria-label="图片 1" aria-pressed={false}>
			图片 1
		</PdfFieldFrame>,
	);
	expect(imageMode).toContain("图片 1");
});
