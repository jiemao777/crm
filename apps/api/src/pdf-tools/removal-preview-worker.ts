import type { PdfRemoval } from "@crm/db/pdf-tools-contracts";
import { applyPdfEdits } from "./engine/apply-edits";
import { getRenderer, rendererOptions } from "./engine/redact";

async function render() {
	console.log = console.warn = console.info = console.error;
	const input = Buffer.from(await Bun.stdin.arrayBuffer());
	const split = input.indexOf(10);
	const { page, removals }: { page: number; removals: PdfRemoval[] } =
		JSON.parse(input.toString("utf8", 0, split));
	const runtime = await getRenderer();
	if (!runtime) return;
	const edited = await applyPdfEdits(
		input.subarray(split + 1),
		{ version: 1, elements: removals },
		{
			acknowledgeSignatureLoss: true,
			fontBytes: null,
			maxPages: 2000,
		},
	);
	const task = runtime.pdfjs.getDocument(rendererOptions(edited));
	try {
		const document = await task.promise;
		const source = await document.getPage(page + 1);
		const base = source.getViewport({ scale: 1 });
		const scale = Math.min(
			2,
			2400 / Math.max(base.width, base.height),
			Math.sqrt(3_000_000 / (base.width * base.height)),
		);
		const viewport = source.getViewport({ scale });
		const canvas = runtime.createCanvas(
			Math.ceil(viewport.width),
			Math.ceil(viewport.height),
		);
		await source.render({
			canvas: canvas as unknown as HTMLCanvasElement,
			viewport,
		}).promise;
		const png = await canvas.encode("png");
		if (png.byteLength <= 4 * 1024 * 1024) await Bun.write(Bun.stdout, png);
	} finally {
		await task.destroy();
	}
}

await render();
